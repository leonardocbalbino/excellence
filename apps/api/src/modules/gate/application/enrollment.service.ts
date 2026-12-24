import { createHash } from 'node:crypto';
import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  type DownloadLink,
  FACE_CONSENT_TEXT,
  FACE_CONSENT_VERSION,
  FACE_LINK_TTL_HOURS,
  FACE_PHOTO_MAX_SIDE,
  FACE_PHOTO_MIN_SIDE,
  type FaceLink,
  type faceLinkInputSchema,
  ProblemType,
  type PublicEnrollment,
  type publicFaceSubmitSchema,
  type publicFaceUploadSchema,
  residenceLabel,
  type UploadTicket,
} from '@excellence/shared';
import type { z } from 'zod';
import { RequestContext } from '../../../common/context/request-context';
import { generateOpaqueToken, sha256 } from '../../../common/crypto/tokens';
import { ProblemException } from '../../../common/errors/problem.exception';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService } from '../../audit/application/audit.service';
import { FilesService } from '../../files/application/files.service';
import { MailSender } from '../../notifications/application/mail-sender';
import { invalidReference } from '../../organization/application/catalog-rules';
import { faceLinkEmail } from '../domain/face-link-email';
import { jpegSize } from '../domain/jpeg';
import { GateChanges } from './gate-changes';
import { GateFeaturesService } from './gate-features.service';
import { gateScope, unitWhere } from './gate-scope';

type FaceLinkInput = z.output<typeof faceLinkInputSchema>;
type FaceUpload = z.output<typeof publicFaceUploadSchema>;
type FaceSubmit = z.output<typeof publicFaceSubmitSchema>;

export function linkInvalid(
  detail = 'Este link não vale mais. Peça um novo à portaria do condomínio.',
): ProblemException {
  return new ProblemException({
    type: ProblemType.EnrollmentLinkInvalid,
    title: 'Gone',
    status: HttpStatus.GONE,
    detail,
  });
}

function photoRejected(detail: string): ProblemException {
  return new ProblemException({
    type: ProblemType.EnrollmentPhotoRejected,
    title: 'Unprocessable Entity',
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    detail,
  });
}

interface ActiveLink {
  id: string;
  companyId: string;
  unitId: string;
  residentId: string;
  createdBy: string;
  pendingFileId: string | null;
  expiresAt: Date;
  company: { name: string };
  unit: { name: string };
  resident: {
    name: string;
    residence: { block: string | null; number: string } | null;
  };
}

/**
 * Cadastro facial por link (ADR 0026). Quem tem `residents:manage` no condomínio gera o link
 * (por compartilhamento ou e-mail); a pessoa abre a página pública, aceita o termo e envia a
 * selfie. Sem aprovação humana: passando nas checagens, o rosto vai para os leitores.
 */
@Injectable()
export class EnrollmentService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
    private readonly files: FilesService,
    private readonly mail: MailSender,
    private readonly changes: GateChanges,
  ) {}

  // ─── Gestão (com login) ───

  async createFaceLink(
    residentId: string,
    input: FaceLinkInput,
    grant: AccessGrant,
  ): Promise<FaceLink> {
    const resident = await this.findResident(residentId, grant);
    if (!resident.isActive) throw invalidReference('residentId', 'Esta pessoa está inativa.');
    await this.features.assertFeature(resident.unitId, 'face');
    const email = input.channel === 'email' ? (input.email ?? resident.email) : null;
    if (input.channel === 'email' && !email) {
      throw invalidReference('email', 'Informe o e-mail para enviar o link.');
    }

    const code = generateOpaqueToken(24);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + FACE_LINK_TTL_HOURS * 3600_000);
    await this.db.client.$transaction(async (tx) => {
      // Um link por vez: o anterior, se ainda não usado, deixa de valer.
      await tx.gateEnrollmentLink.updateMany({
        where: { residentId, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      const link = await tx.gateEnrollmentLink.create({
        data: {
          companyId: grant.companyId,
          unitId: resident.unitId,
          residentId,
          purpose: 'face',
          tokenHash: sha256(code),
          channel: input.channel,
          sentTo: email,
          expiresAt,
          createdBy: grant.userId,
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: 'gate.face_link_created',
          resourceType: 'resident',
          resourceId: residentId,
          metadata: { linkId: link.id, channel: input.channel },
        },
        tx,
      );
    });

    const path = `/f/${code}`;
    const url = this.mail.link(path);
    let emailSent = false;
    let emailError: string | null = null;
    if (email) {
      if (!url) {
        emailError = 'O endereço do site não está configurado (WEB_APP_URL).';
      } else {
        const message = faceLinkEmail({
          name: resident.name,
          unitName: resident.unit.name,
          link: url,
          hours: FACE_LINK_TTL_HOURS,
        });
        const result = await this.mail.send({ to: [email], ...message });
        emailSent = result.sent;
        emailError = result.sent ? null : result.error;
      }
    }
    return { path, url, expiresAt: expiresAt.toISOString(), emailSent, emailError };
  }

  /** Apaga o rosto (ex.: pedido do titular). Sai dos leitores na próxima sincronização. */
  async removeFace(residentId: string, grant: AccessGrant): Promise<void> {
    const resident = await this.findResident(residentId, grant);
    if (!resident.faceFileId) return;
    await this.db.client.$transaction(async (tx) => {
      await tx.resident.update({
        where: { id: residentId },
        data: { faceFileId: null, faceHash: null, faceUpdatedAt: null },
      });
      await this.audit.record(
        { action: 'gate.face_removed', resourceType: 'resident', resourceId: residentId },
        tx,
      );
    });
    await this.files.destroy(resident.faceFileId);
    this.changes.unitChanged(resident.unitId);
  }

  /** Foto do rosto cadastrado. Dado biométrico: cada visualização fica na auditoria. */
  async facePhoto(residentId: string, grant: AccessGrant): Promise<DownloadLink> {
    const resident = await this.findResident(residentId, grant);
    if (!resident.faceFileId) throw new NotFoundException('Esta pessoa não tem rosto cadastrado.');
    await this.audit.record({
      action: 'gate.face_viewed',
      resourceType: 'resident',
      resourceId: residentId,
    });
    return this.files.createDownloadLink(resident.faceFileId, 'inline');
  }

  // ─── Página pública (sem login) ───

  async publicGet(code: string): Promise<PublicEnrollment> {
    const link = await this.activeLink(code);
    return {
      purpose: 'face',
      companyName: link.company.name,
      unitName: link.unit.name,
      residenceLabel: link.resident.residence
        ? residenceLabel(link.resident.residence.block, link.resident.residence.number)
        : null,
      firstName: link.resident.name.split(/\s+/)[0] ?? link.resident.name,
      expiresAt: link.expiresAt.toISOString(),
      consentVersion: FACE_CONSENT_VERSION,
      consentText: [...FACE_CONSENT_TEXT],
    };
  }

  /** Política de envio da selfie direto ao storage (como os demais uploads). */
  async publicUpload(code: string, input: FaceUpload): Promise<UploadTicket> {
    const link = await this.activeLink(code);
    return this.asLink(link, async () => {
      const ticket = await this.files.createUpload({
        purpose: 'gate_face',
        fileName: 'selfie.jpg',
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      });
      await this.db.client.gateEnrollmentLink.update({
        where: { id: link.id },
        data: { pendingFileId: ticket.fileId },
      });
      return ticket;
    });
  }

  async publicSubmit(
    code: string,
    input: FaceSubmit,
    client: { ip: string | null; userAgent: string | null },
  ): Promise<void> {
    const link = await this.activeLink(code);
    if (link.pendingFileId !== input.fileId) {
      throw photoRejected('Envie a foto de novo: o envio anterior não foi encontrado.');
    }
    await this.asLink(link, async () => {
      await this.files.confirmUpload(input.fileId);
      const { content } = await this.files.read(input.fileId);
      const size = jpegSize(content);
      const fits =
        size &&
        Math.min(size.width, size.height) >= FACE_PHOTO_MIN_SIDE &&
        Math.max(size.width, size.height) <= FACE_PHOTO_MAX_SIDE;
      if (!size || !fits) {
        // Foto recusada não fica guardada.
        await this.files.destroy(input.fileId).catch(() => undefined);
        throw photoRejected(
          size
            ? 'O tamanho da foto não serve para o leitor. Tire a selfie de novo.'
            : 'A foto não é um JPEG válido. Tire a selfie de novo.',
        );
      }
      const faceHash = createHash('sha256').update(content).digest('hex').slice(0, 32);
      const now = new Date();
      const previous = await this.db.client.resident.findUniqueOrThrow({
        where: { id: link.residentId },
        select: { faceFileId: true },
      });
      await this.db.client.$transaction(async (tx) => {
        // Marca o link primeiro: dois envios ao mesmo tempo não gravam duas fotos.
        const claimed = await tx.gateEnrollmentLink.updateMany({
          where: { id: link.id, usedAt: null, revokedAt: null },
          data: {
            usedAt: now,
            consentVersion: FACE_CONSENT_VERSION,
            consentIp: client.ip?.slice(0, 64) ?? null,
            userAgent: client.userAgent?.slice(0, 300) ?? null,
          },
        });
        if (claimed.count === 0) throw linkInvalid();
        await tx.resident.update({
          where: { id: link.residentId },
          data: { faceFileId: input.fileId, faceHash, faceUpdatedAt: now },
        });
        await this.audit.record(
          {
            action: 'gate.face_enrolled',
            resourceType: 'resident',
            resourceId: link.residentId,
            // Quem enviou foi a própria pessoa, pelo link (sem usuário).
            actorUserId: null,
            actorIp: client.ip,
            metadata: {
              linkId: link.id,
              consentVersion: FACE_CONSENT_VERSION,
              width: size.width,
              height: size.height,
            },
          },
          tx,
        );
      });
      if (previous.faceFileId && previous.faceFileId !== input.fileId) {
        await this.files.destroy(previous.faceFileId).catch(() => undefined);
      }
    });
    this.changes.unitChanged(link.unitId);
  }

  // ─── interno ───

  private async activeLink(code: string): Promise<ActiveLink> {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) throw linkInvalid();
    const link = await this.prisma.gateEnrollmentLink.findUnique({
      where: { tokenHash: sha256(code) },
      select: {
        id: true,
        companyId: true,
        unitId: true,
        residentId: true,
        createdBy: true,
        pendingFileId: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        company: { select: { name: true } },
        unit: { select: { name: true, isActive: true } },
        resident: {
          select: {
            name: true,
            isActive: true,
            residence: { select: { block: true, number: true } },
          },
        },
      },
    });
    if (
      !link?.resident ||
      !link.residentId ||
      link.usedAt ||
      link.revokedAt ||
      link.expiresAt.getTime() <= Date.now() ||
      !link.unit.isActive ||
      !link.resident.isActive
    ) {
      throw linkInvalid();
    }
    return { ...link, residentId: link.residentId, resident: link.resident };
  }

  /** O envio pela página pública age em nome de quem gerou o link (empresa e arquivo). */
  private asLink<T>(link: ActiveLink, fn: () => Promise<T>): Promise<T> {
    return RequestContext.run({ companyId: link.companyId, userId: link.createdBy }, fn);
  }

  private async findResident(id: string, grant: AccessGrant) {
    const resident = await this.db.client.resident.findFirst({
      where: { id, ...unitWhere(gateScope(grant)) },
      select: {
        id: true,
        unitId: true,
        name: true,
        email: true,
        isActive: true,
        faceFileId: true,
        unit: { select: { name: true } },
      },
    });
    if (!resident) throw new NotFoundException('Pessoa não encontrada.');
    return resident;
  }
}
