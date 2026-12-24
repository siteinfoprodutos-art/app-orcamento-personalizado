import QRCode from 'qrcode';
import {onlyDigits} from './format';
import type {TipoChavePix} from '../types/orcamento';

export function validarCPF(raw: string): boolean {
  const digits = onlyDigits(raw);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(digits[i]) * (10 - i);
  }
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== Number(digits[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(digits[i]) * (11 - i);
  }
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === Number(digits[10]);
}

export function validarCNPJ(raw: string): boolean {
  const digits = onlyDigits(raw);
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const calcDigito = (base: string, pesos: number[]) => {
    let soma = 0;
    for (let i = 0; i < pesos.length; i++) {
      soma += Number(base[i]) * pesos[i];
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const d1 = calcDigito(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== Number(digits[12])) return false;

  const d2 = calcDigito(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === Number(digits[13]);
}

export function validarEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 77) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validarTelefonePix(raw: string): boolean {
  let digits = onlyDigits(raw);
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.length !== 10 && digits.length !== 11) return false;
  const ddd = Number(digits.slice(0, 2));
  return ddd >= 11 && ddd <= 99;
}

export function validarChaveAleatoria(raw: string): boolean {
  const trimmed = raw.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
}

export interface ResultadoValidacaoPix {
  valido: boolean;
  erro?: string;
  chaveNormalizada: string;
}

export function validarChavePix(tipo: TipoChavePix, chaveRaw: string): ResultadoValidacaoPix {
  const trimmed = chaveRaw.trim();
  if (!trimmed) {
    return {valido: false, erro: 'Informe a chave Pix.', chaveNormalizada: ''};
  }

  switch (tipo) {
    case 'cpf': {
      const digits = onlyDigits(trimmed);
      if (!validarCPF(digits)) {
        return {
          valido: false,
          erro: 'CPF inválido. Confira os 11 dígitos e os dígitos verificadores.',
          chaveNormalizada: digits,
        };
      }
      return {valido: true, chaveNormalizada: digits};
    }
    case 'cnpj': {
      const digits = onlyDigits(trimmed);
      if (!validarCNPJ(digits)) {
        return {
          valido: false,
          erro: 'CNPJ inválido. Confira os 14 dígitos e os dígitos verificadores.',
          chaveNormalizada: digits,
        };
      }
      return {valido: true, chaveNormalizada: digits};
    }
    case 'telefone': {
      if (!validarTelefonePix(trimmed)) {
        return {
          valido: false,
          erro: 'Telefone inválido. Informe DDD + número (ex.: (11) 99999-9999).',
          chaveNormalizada: '',
        };
      }
      let digits = onlyDigits(trimmed);
      if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
        digits = digits.slice(2);
      }
      return {valido: true, chaveNormalizada: `+55${digits}`};
    }
    case 'email': {
      const lower = trimmed.toLowerCase();
      if (!validarEmail(lower)) {
        return {
          valido: false,
          erro: 'E-mail inválido. Verifique o endereço digitado.',
          chaveNormalizada: lower,
        };
      }
      return {valido: true, chaveNormalizada: lower};
    }
    case 'aleatoria': {
      const lower = trimmed.toLowerCase();
      if (!validarChaveAleatoria(lower)) {
        return {
          valido: false,
          erro: 'Chave aleatória inválida. Use o formato padrão com 36 caracteres (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).',
          chaveNormalizada: lower,
        };
      }
      return {valido: true, chaveNormalizada: lower};
    }
  }
}

export function sanitizarTextoPix(texto: string, maxLen: number): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, maxLen)
    .trim();
}

export function sanitizarTxIdPix(txid?: string): string {
  const clean = (txid || '***').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 25);
  return clean || '***';
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function calcularCRC16CCITT(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface GerarPixParams {
  tipoChave: TipoChavePix;
  chave: string;
  nomeBeneficiario: string;
  cidade: string;
  valor?: number | null;
  txid?: string;
}

export function gerarCodigoPixEMV({
  tipoChave,
  chave,
  nomeBeneficiario,
  cidade,
  valor,
  txid,
}: GerarPixParams): string | null {
  const validacao = validarChavePix(tipoChave, chave);
  if (!validacao.valido || !validacao.chaveNormalizada) {
    return null;
  }

  const nome = sanitizarTextoPix(nomeBeneficiario || 'RECEBEDOR', 25) || 'RECEBEDOR';
  const cidadeClean = sanitizarTextoPix(cidade || 'SAO PAULO', 15) || 'SAO PAULO';
  const txidClean = sanitizarTxIdPix(txid);

  const merchantAccount = tlv(
    '26',
    tlv('00', 'br.gov.bcb.pix') + tlv('01', validacao.chaveNormalizada),
  );

  const valorTag =
    typeof valor === 'number' && Number.isFinite(valor) && valor > 0
      ? tlv('54', valor.toFixed(2))
      : '';

  const additionalData = tlv('62', tlv('05', txidClean));

  const semCrc =
    tlv('00', '01') +
    merchantAccount +
    tlv('52', '0000') +
    tlv('53', '986') +
    valorTag +
    tlv('58', 'BR') +
    tlv('59', nome) +
    tlv('60', cidadeClean) +
    additionalData +
    '6304';

  const crc = calcularCRC16CCITT(semCrc);
  return `${semCrc}${crc}`;
}

export async function gerarQrCodeDataUrl(payload: string, width = 260): Promise<string> {
  return QRCode.toDataURL(payload, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });
}

export function labelTipoChavePix(tipo: TipoChavePix): string {
  switch (tipo) {
    case 'cpf':
      return 'CPF';
    case 'cnpj':
      return 'CNPJ';
    case 'telefone':
      return 'Telefone';
    case 'email':
      return 'E-mail';
    case 'aleatoria':
      return 'Chave aleatória';
  }
}

export function formatarChavePixExibicao(tipo: TipoChavePix, chave: string): string {
  if (tipo === 'telefone') {
    let digits = onlyDigits(chave);
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
      digits = digits.slice(2);
    }
    if (digits.length === 11) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
  }
  return chave;
}
