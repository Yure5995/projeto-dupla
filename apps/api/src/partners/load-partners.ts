import { civilDateToDb, todayInSaoPaulo } from "../common/civil-date";
import type { PrismaClient } from "../generated/prisma/client";
import { PartnersFile } from "./partners.schemas";
import { PARTNER_TEXTS as T } from "./partners.texts";

export interface LoadPartnersResult {
  partners: number;
  created: number;
  updated: number;
  unchanged: number;
}

/** Domínios reservados, que não entregam e-mail a ninguém (RFC 2606). */
const RESERVED_DOMAIN = /[@.](test|example|invalid|example\.(com|net|org))$/i;

type Terms = PartnersFile["partners"][number]["terms"][number];

/** Colunas da linha, com os campos do outro tipo de parceiro nulos. */
function columns(terms: Terms) {
  const consortium = "adminFeeRate" in terms ? terms : null;
  const financing = "monthlyRate" in terms ? terms : null;
  return {
    maxMonths: terms.maxMonths,
    commissionRate: terms.commissionRate,
    adminFeeRate: consortium?.adminFeeRate ?? null,
    reserveFundRate: consortium?.reserveFundRate ?? null,
    monthlyRate: financing?.monthlyRate ?? null,
    upfrontFees: financing ? BigInt(financing.upfrontFees) : null,
    monthlyFees: financing ? BigInt(financing.monthlyFees) : null,
    iofRate: financing?.iofRate ?? null,
  };
}

/**
 * Carrega os parceiros de um arquivo (M4-11, RF-PAR-04). Rodar de novo não duplica nada.
 * Taxa que já começou a valer não muda: a nova entra com outra data, e a antiga fica no histórico.
 * Parceiro que não está no arquivo fica como está. Tudo ou nada: um erro desfaz a carga inteira.
 */
export async function loadPartners(
  prisma: PrismaClient,
  input: unknown,
  options: { production: boolean; today?: string },
): Promise<LoadPartnersResult> {
  const file = PartnersFile.parse(input);
  if (file.fictitious && options.production) throw new Error(T.fictitiousInProduction);
  const realEmail = ({ contactEmail }: { contactEmail?: string | null }) =>
    !!contactEmail && !RESERVED_DOMAIN.test(contactEmail);
  if (file.fictitious && file.partners.some(realEmail)) throw new Error(T.realEmailInFictitious);
  const today = options.today ?? todayInSaoPaulo();
  const result: LoadPartnersResult = {
    partners: file.partners.length,
    created: 0,
    updated: 0,
    unchanged: 0,
  };

  await prisma.$transaction(async (tx) => {
    for (const item of file.partners) {
      const current = await tx.partner.findUnique({
        where: { key: item.key },
        include: { terms: true },
      });
      if (current && (current.kind !== item.kind || current.fictitious !== file.fictitious)) {
        throw new Error(T.kindChanged(item.key));
      }
      const data = {
        name: item.name,
        // Sem o campo no arquivo, o contato fica como está; nulo apaga.
        ...(item.contactEmail === undefined ? {} : { contactEmail: item.contactEmail }),
        archivedAt: item.active ? null : (current?.archivedAt ?? new Date()),
      };
      const { id: partnerId } = current
        ? await tx.partner.update({ where: { id: current.id }, data })
        : await tx.partner.create({
            data: { ...data, key: item.key, kind: item.kind, fictitious: file.fictitious },
          });

      for (const terms of item.terms) {
        const { assetKind } = terms;
        const validFrom = civilDateToDb(terms.validFrom);
        const values = columns(terms);
        const sameAsset = (current?.terms ?? []).filter((t) => t.assetKind === assetKind);
        const existing = sameAsset.find((t) => t.validFrom.getTime() === validFrom.getTime());
        const names = Object.keys(values) as (keyof typeof values)[];
        if (existing && names.every((name) => existing[name] === values[name])) {
          result.unchanged++;
          continue;
        }
        // Linha que já vale não muda, e data passada só entra quando o bem ainda não tinha taxa.
        const rewritesPast = existing
          ? terms.validFrom <= today
          : terms.validFrom < today && sameAsset.length > 0;
        if (rewritesPast) throw new Error(T.pastTerms(item.key, assetKind, terms.validFrom));
        if (existing) {
          await tx.partnerTerms.update({ where: { id: existing.id }, data: values });
          result.updated++;
        } else {
          await tx.partnerTerms.create({ data: { partnerId, assetKind, validFrom, ...values } });
          result.created++;
        }
      }
    }
  });
  return result;
}
