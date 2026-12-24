import { systemEmailHtml } from '../../notifications/domain/system-email';

/** E-mail com o link do cadastro facial. */
export function faceLinkEmail(data: {
  name: string;
  unitName: string;
  link: string;
  hours: number;
}): { subject: string; text: string; html: string } {
  const subject = `Cadastro facial · ${data.unitName}`;
  const message = `O condomínio ${data.unitName} pediu o cadastro do seu rosto para liberar a sua entrada pelos leitores faciais. Abra o link no celular, leia o termo e tire uma selfie.`;
  const info = `O link vale por ${String(data.hours)} horas e só pode ser usado uma vez. Se você não esperava este e-mail, ignore: nada é cadastrado sem a sua selfie.`;
  const firstName = data.name.split(/\s+/)[0] ?? data.name;
  const text = [`Olá, ${firstName}!`, '', message, '', data.link, '', info].join('\n');
  const html = systemEmailHtml({
    category: 'Portaria',
    title: 'Cadastre o seu rosto',
    userName: firstName,
    message,
    info: { label: 'Importante', content: info },
    action: { url: data.link, text: 'Fazer o cadastro facial' },
  });
  return { subject, text, html };
}
