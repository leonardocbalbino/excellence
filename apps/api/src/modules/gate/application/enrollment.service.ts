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
import { gateScope, personWhere } from './gate-scope';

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

/** De quem é o rosto: pessoa do condomínio ou visitante (ADR 0028). */
export interface FaceSubject {
  type: 'resident' | 'visitor';
  id: string;
}

interface SubjectInfo {
  id: string;
  unitId: string;
  name: string;
  email: string | null;
  /** Inativa, visita cancelada ou encerrada: não recebe link. */
  active: boolean;
  faceFileId: string | null;
  unitName: string;
  /** Fim da visita: o link não vale além dele. */
  validUntil: Date | null;
}

interface ActiveLink {
  id: string;
  companyId: string;
  unitId: string;
  subject: FaceSubject;
  createdBy: string;
  pendingFileId: string | null;
  expiresAt: Date;
  company: { name: string };
  unit: { name: string };
  person: {
    name: string;
    residence: { block: string | null; number: string } | null;
  };
  visit: { validFrom: Date; validUntil: Date } | null;
}

const PERSON_SELECT = {
  name: true,
  residence: { select: { block: true, number: true } },
} as const;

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
    subject: FaceSubject,
    input: FaceLinkInput,
    grant: AccessGrant,
  ): Promise<FaceLink> {
    const person = await this.findSubject(subject, grant);
    if (!person.active) {
      throw invalidReference(
        `${subject.type}Id`,
        subject.type === 'visitor'
          ? 'Esta visita já terminou ou foi cancelada.'
          : 'Esta pessoa está inativa.',
      );
    }
    await this.features.assertFeature(person.unitId, 'face');
    if (subject.type === 'visitor') await this.features.assertFeature(person.unitId, 'visitors');
    const email = input.channel === 'email' ? (input.email ?? person.email) : null;
    if (input.channel === 'email' && !email) {
      throw invalidReference('email', 'Informe o e-mail para enviar o link.');
    }

    const code = generateOpaqueToken(24);
    const now = new Date();
    const ttl = new Date(now.getTime() + FACE_LINK_TTL_HOURS * 3600_000);
    // O link do visitante não vale além do fim da visita.
    const expiresAt = person.validUntil && person.validUntil < ttl ? person.validUntil : ttl;
    const owner =
      subject.type === 'resident' ? { residentId: subject.id } : { visitorId: subject.id };
    await this.db.client.$transaction(async (tx) => {
      // Um link por vez: o anterior, se ainda não usado, deixa de valer.
      await tx.gateEnrollmentLink.updateMany({
        where: { ...owner, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      const link = await tx.gateEnrollmentLink.create({
        data: {
          companyId: grant.companyId,
          unitId: person.unitId,
          ...owner,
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
          resourceType: subject.type,
          resourceId: subject.id,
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
          name: person.name,
          unitName: person.unitName,
          link: url,
          hours: Math.max(1, Math.round((expiresAt.getTime() - now.getTime()) / 3600_000)),
        });
        const result = await this.mail.send({ to: [email], ...message });
        emailSent = result.sent;
        emailError = result.sent ? null : result.error;
      }
    }
    return { path, url, expiresAt: expiresAt.toISOString(), emailSent, emailError };
  }

  /** Apaga o rosto (ex.: pedido do titular). Sai dos leitores na próxima sincronização. */
  async removeFace(subject: FaceSubject, grant: AccessGrant): Promise<void> {
    const person = await this.findSubject(subject, grant);
    if (!person.faceFileId) return;
    const cleared = { faceFileId: null, faceHash: null, faceUpdatedAt: null };
    await this.db.client.$transaction(async (tx) => {
      if (subject.type === 'resident') {
        await tx.resident.update({ where: { id: subject.id }, data: cleared });
      } else {
        await tx.visitor.update({ where: { id: subject.id }, data: cleared });
      }
      await this.audit.record(
        { action: 'gate.face_removed', resourceType: subject.type, resourceId: subject.id },
        tx,
      );
    });
    await this.files.destroy(person.faceFileId);
    this.changes.unitChanged(person.unitId);
  }

  /** Foto do rosto cadastrado. Dado biométrico: cada visualização fica na auditoria. */
  async facePhoto(subject: FaceSubject, grant: AccessGrant): Promise<DownloadLink> {
    const person = await this.findSubject(subject, grant);
    if (!person.faceFileId) throw new NotFoundException('Esta pessoa não tem rosto cadastrado.');
    await this.audit.record({
      action: 'gate.face_viewed',
      resourceType: subject.type,
      resourceId: subject.id,
    });
    return this.files.createDownloadLink(person.faceFileId, 'inline');
  }

  // ─── Página pública (sem login) ───

  async publicGet(code: string): Promise<PublicEnrollment> {
    const link = await this.activeLink(code);
    return {
      purpose: 'face',
      companyName: link.company.name,
      unitName: link.unit.name,
      residenceLabel: link.person.residence
        ? residenceLabel(link.person.residence.block, link.person.residence.number)
        : null,
      firstName: link.person.name.split(/\s+/)[0] ?? link.person.name,
      expiresAt: link.expiresAt.toISOString(),
      visit: link.visit
        ? {
            validFrom: link.visit.validFrom.toISOString(),
            validUntil: link.visit.validUntil.toISOString(),
          }
        : null,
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
      const subject = link.subject;
      const previous =
        subject.type === 'resident'
          ? await this.db.client.resident.findUniqueOrThrow({
              where: { id: subject.id },
              select: { faceFileId: true },
            })
          : await this.db.client.visitor.findUniqueOrThrow({
              where: { id: subject.id },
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
        const face = { faceFileId: input.fileId, faceHash, faceUpdatedAt: now };
        if (subject.type === 'resident') {
          await tx.resident.update({ where: { id: subject.id }, data: face });
        } else {
          await tx.visitor.update({ where: { id: subject.id }, data: face });
        }
        await this.audit.record(
          {
            action: 'gate.face_enrolled',
            resourceType: subject.type,
            resourceId: subject.id,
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
        visitorId: true,
        createdBy: true,
        pendingFileId: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        company: { select: { name: true } },
        unit: { select: { name: true, isActive: true } },
        resident: { select: { ...PERSON_SELECT, isActive: true } },
        visitor: {
          select: { ...PERSON_SELECT, validFrom: true, validUntil: true, cancelledAt: true },
        },
      },
    });
    const now = Date.now();
    if (
      !link ||
      link.usedAt ||
      link.revokedAt ||
      link.expiresAt.getTime() <= now ||
      !link.unit.isActive
    ) {
      throw linkInvalid();
    }
    const base = {
      id: link.id,
      companyId: link.companyId,
      unitId: link.unitId,
      createdBy: link.createdBy,
      pendingFileId: link.pendingFileId,
      expiresAt: link.expiresAt,
      company: link.company,
      unit: link.unit,
    };
    if (link.residentId && link.resident?.isActive) {
      return {
        ...base,
        subject: { type: 'resident', id: link.residentId },
        person: link.resident,
        visit: null,
      };
    }
    const visitor = link.visitor;
    if (link.visitorId && visitor && !visitor.cancelledAt && visitor.validUntil.getTime() > now) {
      return {
        ...base,
        subject: { type: 'visitor', id: link.visitorId },
        person: visitor,
        visit: { validFrom: visitor.validFrom, validUntil: visitor.validUntil },
      };
    }
    throw linkInvalid();
  }

  /** O envio pela página pública age em nome de quem gerou o link (empresa e arquivo). */
  private asLink<T>(link: ActiveLink, fn: () => Promise<T>): Promise<T> {
    return RequestContext.run({ companyId: link.companyId, userId: link.createdBy }, fn);
  }

  private async findSubject(subject: FaceSubject, grant: AccessGrant): Promise<SubjectInfo> {
    // Morador gera o convite da própria visita (unidade residencial no escopo, ADR 0031).
    const where = { id: subject.id, ...personWhere(gateScope(grant)) };
    const common = {
      id: true,
      unitId: true,
      name: true,
      email: true,
      faceFileId: true,
      unit: { select: { name: true } },
    } as const;
    if (subject.type === 'resident') {
      const resident = await this.db.client.resident.findFirst({
        where,
        select: { ...common, isActive: true },
      });
      if (!resident) throw new NotFoundException('Pessoa não encontrada.');
      return {
        ...resident,
        active: resident.isActive,
        unitName: resident.unit.name,
        validUntil: null,
      };
    }
    const visitor = await this.db.client.visitor.findFirst({
      where,
      select: { ...common, validUntil: true, cancelledAt: true },
    });
    if (!visitor) throw new NotFoundException('Visitante não encontrado.');
    return {
      ...visitor,
      active: !visitor.cancelledAt && visitor.validUntil.getTime() > Date.now(),
      unitName: visitor.unit.name,
    };
  }
}
