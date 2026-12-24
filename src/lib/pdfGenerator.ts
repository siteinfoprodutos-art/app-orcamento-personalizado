import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {agruparOrcamentoPorCategoria, round2} from './dynamicFields';
import {
  buildPublicQuoteUrl,
  formatCurrency,
  formatDateBR,
  formatItemCalculo,
  formatNumeroOrcamento,
  formatOrcamentoPdfFilename,
  formatQuantidadeBR,
  formatSubtotalMateriais,
  formatValidityDateBR,
  parseHexColorRgb,
} from './format';
import {formatarContaMaoObraItem} from './serviceCalculator';
import {
  formatarChavePixExibicao,
  gerarCodigoPixEMV,
  gerarQrCodeDataUrl,
  labelTipoChavePix,
} from './pix';
import type {
  Categoria,
  FormaPagamento,
  ItemOrcamento,
  Orcamento,
  Perfil,
  TipoChavePix,
} from '../types/orcamento';

export interface OpcoesPdfOrcamento {
  mostrarPrecosMateriais: boolean;
  incluirFormasPagamentoPix: boolean;
  incluirLinkAprovacaoOnline: boolean;
}

export interface ResultadoPdfOrcamento {
  blob: Blob;
  fileName: string;
  pageCount: number;
}

type Rgb = [number, number, number];

function mixColor(base: Rgb, target: Rgb, amount: number): Rgb {
  return [
    Math.round(base[0] + (target[0] - base[0]) * amount),
    Math.round(base[1] + (target[1] - base[1]) * amount),
    Math.round(base[2] + (target[2] - base[2]) * amount),
  ];
}

function lighten(rgb: Rgb, amount: number): Rgb {
  return mixColor(rgb, [255, 255, 255], amount);
}

function darken(rgb: Rgb, amount: number): Rgb {
  return mixColor(rgb, [15, 23, 42], amount);
}

async function loadImageAsDataUrl(
  url: string,
): Promise<{dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number} | null> {
  try {
    if (
      !url ||
      (!url.startsWith('https://') && !url.startsWith('http://') && !url.startsWith('data:image/'))
    ) {
      return null;
    }
    const response = await fetch(url, {mode: 'cors'});
    if (!response.ok) return null;
    const blob = await response.blob();
    const format: 'PNG' | 'JPEG' = blob.type.includes('png') ? 'PNG' : 'JPEG';

    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });

    if (!dataUrl) return null;

    const dims = await new Promise<{width: number; height: number}>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({width: img.naturalWidth || 1, height: img.naturalHeight || 1});
      img.onerror = () => resolve({width: 1, height: 1});
      img.src = dataUrl;
    });

    return {dataUrl, format, width: dims.width, height: dims.height};
  } catch {
    return null;
  }
}

function drawFittedImage(
  doc: jsPDF,
  img: {dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number},
  x: number,
  y: number,
  maxW: number,
  maxH: number,
) {
  const ratio = img.width / (img.height || 1);
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  const offsetY = y + (maxH - h) / 2;
  doc.addImage(img.dataUrl, img.format, x, offsetY, w, h, undefined, 'FAST');
}

function drawCategoryVectorIcon(
  doc: jsPDF,
  icone: string | null | undefined,
  x: number,
  y: number,
  size: number,
  bgColor: Rgb,
) {
  doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
  doc.roundedRect(x, y, size, size, 1.3, 1.3, 'F');

  doc.setDrawColor(255, 255, 255);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.38);

  const cx = x + size / 2;
  const cy = y + size / 2;
  const name = (icone || '').toLowerCase();

  if (name.includes('zap') || name.includes('bolt') || name.includes('eletr')) {
    // Raio simples
    doc.line(cx + 0.5, y + 1.1, cx - 1.0, cy + 0.2);
    doc.line(cx - 1.0, cy + 0.2, cx + 0.2, cy + 0.2);
    doc.line(cx + 0.2, cy + 0.2, cx - 0.5, y + size - 1.1);
  } else if (name.includes('drop') || name.includes('hidr') || name.includes('water') || name.includes('agua')) {
    // Gota
    doc.circle(cx, cy + 0.6, 1.15, 'S');
    doc.line(cx, y + 1.1, cx - 1.0, cy + 0.2);
    doc.line(cx, y + 1.1, cx + 1.0, cy + 0.2);
  } else if (name.includes('paint') || name.includes('brush') || name.includes('roller') || name.includes('pint')) {
    // Rolo de pintura
    doc.rect(cx - 1.4, y + 1.3, 2.8, 1.5, 'S');
    doc.line(cx + 1.4, y + 2.0, cx + 1.8, y + 2.0);
    doc.line(cx + 1.8, y + 2.0, cx + 1.8, cy + 0.4);
    doc.line(cx + 1.8, cy + 0.4, cx, cy + 0.4);
    doc.line(cx, cy + 0.4, cx, y + size - 1.0);
  } else if (name.includes('hammer') || name.includes('brick') || name.includes('alven') || name.includes('constru')) {
    // Tijolo / muro
    doc.rect(x + 1.2, y + 1.6, size - 2.4, size - 3.2, 'S');
    doc.line(x + 1.2, cy, x + size - 1.2, cy);
    doc.line(cx, y + 1.6, cx, cy);
  } else if (name.includes('wrench') || name.includes('tool') || name.includes('repar') || name.includes('manut')) {
    // Chave simples diagonal
    doc.line(x + 1.6, y + size - 1.6, x + size - 1.8, y + 1.8);
    doc.circle(x + size - 1.8, y + 1.8, 0.75, 'S');
  } else {
    // Camadas / quadrado geométrico neutro
    doc.rect(x + 1.5, y + 1.5, size - 3, size - 3, 'S');
    doc.circle(cx, cy, 0.55, 'F');
  }
}

export async function gerarOrcamentoPdfBlob(
  orcamento: Orcamento,
  itens: ItemOrcamento[],
  perfil: Perfil | null,
  categorias: Categoria[],
  baseUrlOverride?: string,
  formasPagamento: FormaPagamento[] = [],
  opcoesOverride?: Partial<OpcoesPdfOrcamento>,
): Promise<ResultadoPdfOrcamento> {
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const HEADER_TOP_PAGE1 = 41;
  const HEADER_TOP_NEXT = 30;
  const FOOTER_LINE_Y = pageHeight - 16; // 281mm
  const CONTENT_BOTTOM_LIMIT = FOOTER_LINE_Y - 6; // 275mm

  const accent: Rgb = parseHexColorRgb(perfil?.cor_destaque, [15, 118, 110]);
  const accentSoft: Rgb = lighten(accent, 0.92);
  const accentBorder: Rgb = lighten(accent, 0.74);
  const accentDark: Rgb = darken(accent, 0.25);

  const sectionPalette: Rgb[] = [
    accent,
    [51, 65, 85],
    [3, 105, 161],
    [180, 83, 9],
    [67, 56, 202],
  ];

  const opcoes: OpcoesPdfOrcamento = {
    mostrarPrecosMateriais:
      opcoesOverride?.mostrarPrecosMateriais ?? orcamento.mostrar_precos_materiais !== false,
    incluirFormasPagamentoPix: opcoesOverride?.incluirFormasPagamentoPix ?? true,
    incluirLinkAprovacaoOnline: opcoesOverride?.incluirLinkAprovacaoOnline ?? true,
  };

  const grupos = agruparOrcamentoPorCategoria(
    orcamento.categoria,
    orcamento.dados_categoria,
    itens,
    categorias,
  );

  const temNumeroReal =
    typeof orcamento.numero === 'number' &&
    Number.isFinite(orcamento.numero) &&
    orcamento.numero > 0;
  const numeroExibicao = formatNumeroOrcamento(orcamento.numero, orcamento.id);
  const tituloNumeroOrcamento = temNumeroReal
    ? `ORÇAMENTO Nº ${numeroExibicao}`
    : `ORÇAMENTO ${numeroExibicao}`;

  const dataEmissao = formatDateBR(orcamento.created_at);
  const validadeDias =
    typeof orcamento.validade_dias === 'number' && orcamento.validade_dias > 0
      ? Math.floor(orcamento.validade_dias)
      : null;
  const dataValidade = validadeDias ? formatValidityDateBR(orcamento.created_at, validadeDias) : null;

  const logoImg = perfil?.logo_url ? await loadImageAsDataUrl(perfil.logo_url) : null;

  const publicUrl =
    opcoes.incluirLinkAprovacaoOnline && orcamento.token_publico
      ? buildPublicQuoteUrl(orcamento.token_publico, baseUrlOverride)
      : '';

  const getTableBottomY = (fallbackY: number) =>
    ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? fallbackY);

  let y = HEADER_TOP_PAGE1;

  const ensureSpace = (needed: number) => {
    if (y + needed > CONTENT_BOTTOM_LIMIT) {
      doc.addPage();
      y = HEADER_TOP_NEXT;
    }
  };

  // =========================================================================
  // 1. BLOCOS PRESTADOR E CLIENTE (somente dados reais)
  // =========================================================================
  const prestadorLinhas: string[] = [];
  if (perfil?.nome_empresa?.trim()) prestadorLinhas.push(perfil.nome_empresa.trim());
  if (perfil?.documento?.trim()) prestadorLinhas.push(`CNPJ/CPF: ${perfil.documento.trim()}`);
  if (perfil?.telefone?.trim()) prestadorLinhas.push(`WhatsApp: ${perfil.telefone.trim()}`);
  if (perfil?.cidade?.trim()) prestadorLinhas.push(`Cidade: ${perfil.cidade.trim()}`);

  const clienteLinhas: string[] = [];
  if (orcamento.cliente_nome?.trim()) clienteLinhas.push(orcamento.cliente_nome.trim());
  if (orcamento.cliente_telefone?.trim()) {
    clienteLinhas.push(`Telefone: ${orcamento.cliente_telefone.trim()}`);
  }

  const gapCol = 5;
  const cardW = (contentWidth - gapCol) / 2;
  const maxLinesCard = Math.max(prestadorLinhas.length, clienteLinhas.length, 1);
  const infoCardH = Math.max(22, 10 + maxLinesCard * 4.5);

  // Card Prestador
  doc.setFillColor(249, 250, 251);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, cardW, infoCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(accent[0], accent[1], accent[2]);
  doc.text('PRESTADOR', margin + 4.5, y + 5.5);

  let py = y + 10.5;
  prestadorLinhas.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.8 : 8.4);
    doc.setTextColor(idx === 0 ? 17 : 71, idx === 0 ? 24 : 85, idx === 0 ? 39 : 105);
    const wrapped = doc.splitTextToSize(line, cardW - 9);
    doc.text(wrapped[0] || '', margin + 4.5, py);
    py += idx === 0 ? 4.8 : 4.2;
  });

  // Card Cliente
  const cxRight = margin + cardW + gapCol;
  doc.setFillColor(249, 250, 251);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(cxRight, y, cardW, infoCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(accent[0], accent[1], accent[2]);
  doc.text('CLIENTE', cxRight + 4.5, y + 5.5);

  let cyLine = y + 10.5;
  clienteLinhas.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.8 : 8.4);
    doc.setTextColor(idx === 0 ? 17 : 71, idx === 0 ? 24 : 85, idx === 0 ? 39 : 105);
    const wrapped = doc.splitTextToSize(line, cardW - 9);
    doc.text(wrapped[0] || '', cxRight + 4.5, cyLine);
    cyLine += idx === 0 ? 4.8 : 4.2;
  });

  y += infoCardH + 7;

  // =========================================================================
  // 2. SEÇÕES POR CATEGORIA (Serviço 2 colunas → Materiais → Mão de obra → Subtotal)
  // =========================================================================
  grupos.forEach((grupo, grupoIdx) => {
    const secColor = sectionPalette[grupoIdx % sectionPalette.length];
    const secSoft = lighten(secColor, 0.93);
    const secBorder = lighten(secColor, 0.78);
    const secDark = darken(secColor, 0.25);

    const subtotalVisivel = opcoes.mostrarPrecosMateriais
      ? grupo.subtotalTotal
      : grupo.subtotalMaoObra;
    const matSub = formatSubtotalMateriais(
      grupo.subtotalMateriais,
      grupo.qtdMateriaisComPreco,
      grupo.qtdMateriaisSemPreco,
    );

    // Mantém título da seção junto do primeiro conteúdo
    ensureSpace(32);

    // Cabeçalho da seção com ícone vetorial e cor
    doc.setFillColor(secSoft[0], secSoft[1], secSoft[2]);
    doc.setDrawColor(secBorder[0], secBorder[1], secBorder[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, 10.5, 1.8, 1.8, 'FD');

    drawCategoryVectorIcon(doc, grupo.icone, margin + 2.6, y + 2.1, 6.2, secColor);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(secDark[0], secDark[1], secDark[2]);
    doc.text(grupo.nome.toUpperCase(), margin + 11.2, y + 6.9);

    doc.setFontSize(9.2);
    doc.setTextColor(secColor[0], secColor[1], secColor[2]);
    doc.text(
      `Subtotal: ${formatCurrency(subtotalVisivel)}`,
      pageWidth - margin - 4,
      y + 6.8,
      {align: 'right'},
    );

    y += 13.5;

    // 2a. Dados do serviço em DUAS colunas
    if (grupo.camposResumo.length > 0) {
      const pairsBody: string[][] = [];
      for (let i = 0; i < grupo.camposResumo.length; i += 2) {
        const leftItem = grupo.camposResumo[i];
        const rightItem = grupo.camposResumo[i + 1];
        const leftText = `${leftItem.label}\n${
          leftItem.linhasGrupo ? leftItem.linhasGrupo.join('\n') : leftItem.valorFormatado
        }`;
        const rightText = rightItem
          ? `${rightItem.label}\n${
              rightItem.linhasGrupo ? rightItem.linhasGrupo.join('\n') : rightItem.valorFormatado
            }`
          : '';
        pairsBody.push([leftText, rightText]);
      }

      autoTable(doc, {
        startY: y,
        margin: {left: margin, right: margin, top: HEADER_TOP_NEXT, bottom: 24},
        theme: 'plain',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: {
          font: 'helvetica',
          fontSize: 8.3,
          cellPadding: {top: 2.2, right: 3.5, bottom: 2.2, left: 3.5},
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [71, 85, 105],
          fontStyle: 'bold',
          fontSize: 7.5,
          cellPadding: {top: 1.8, right: 3.5, bottom: 1.8, left: 3.5},
        },
        columnStyles: {
          0: {cellWidth: contentWidth / 2},
          1: {cellWidth: contentWidth / 2},
        },
        head: [['DADOS DO SERVIÇO', '']],
        body: pairsBody,
        didParseCell: (data) => {
          if (data.section === 'body' && data.cell.raw === '') {
            data.cell.styles.fillColor = [255, 255, 255];
          }
        },
      });

      y = getTableBottomY(y) + 4.5;
    }

    // 2b. Tabela de Materiais (descrição, quantidade, unidade, valor unitário, subtotal)
    if (grupo.materiais.length > 0) {
      ensureSpace(22);

      if (opcoes.mostrarPrecosMateriais) {
        const matBody = grupo.materiais.map((item) => {
          const semPreco =
            item.preco_unitario === null ||
            item.preco_unitario === undefined ||
            !Number.isFinite(Number(item.preco_unitario));
          const qtd = Number(item.quantidade || 0);
          const unitVal = semPreco ? 0 : Number(item.preco_unitario);
          const sub = semPreco ? 0 : round2(qtd * unitVal);

          return [
            item.descricao,
            formatQuantidadeBR(qtd),
            item.unidade || 'un',
            semPreco ? '—' : formatCurrency(unitVal),
            semPreco ? 'A consultar' : formatCurrency(sub),
          ];
        });

        const footMatTexto = matSub.complemento
          ? `${matSub.texto} (${matSub.complemento})`
          : matSub.texto;

        autoTable(doc, {
          startY: y,
          margin: {left: margin, right: margin, top: HEADER_TOP_NEXT, bottom: 24},
          theme: 'striped',
          rowPageBreak: 'avoid',
          showHead: 'everyPage',
          alternateRowStyles: {fillColor: [248, 250, 252]},
          styles: {
            font: 'helvetica',
            fontSize: 8.3,
            cellPadding: {top: 2.5, right: 2.8, bottom: 2.5, left: 2.8},
            textColor: [30, 41, 59],
            lineColor: [226, 232, 240],
            lineWidth: 0.15,
            overflow: 'linebreak',
          },
          headStyles: {
            fillColor: secColor,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 7.8,
          },
          columnStyles: {
            0: {cellWidth: 'auto', halign: 'left'},
            1: {cellWidth: 16, halign: 'right'},
            2: {cellWidth: 18, halign: 'center'},
            3: {cellWidth: 27, halign: 'right'},
            4: {cellWidth: 30, halign: 'right', fontStyle: 'bold'},
          },
          head: [['Material (Descrição)', 'Qtd', 'Unid.', 'Valor unit.', 'Subtotal']],
          body: matBody,
          foot: [[
            {content: `Subtotal Materiais — ${grupo.nome}`, colSpan: 3, styles: {halign: 'left'}},
            {content: footMatTexto, colSpan: 2, styles: {halign: 'right'}},
          ]],
          footStyles: {
            fillColor: secSoft,
            textColor: secDark,
            fontStyle: 'bold',
            fontSize: 8.2,
          },
          didParseCell: (data) => {
            if (data.section === 'head') {
              if (data.column.index === 1 || data.column.index === 3 || data.column.index === 4) {
                data.cell.styles.halign = 'right';
              } else if (data.column.index === 2) {
                data.cell.styles.halign = 'center';
              }
            }
            if (
              data.section === 'body' &&
              data.column.index === 4 &&
              data.cell.raw === 'A consultar'
            ) {
              data.cell.styles.textColor = [180, 83, 9];
              data.cell.styles.fontStyle = 'italic';
            }
          },
        });
      } else {
        autoTable(doc, {
          startY: y,
          margin: {left: margin, right: margin, top: HEADER_TOP_NEXT, bottom: 24},
          theme: 'striped',
          rowPageBreak: 'avoid',
          showHead: 'everyPage',
          alternateRowStyles: {fillColor: [248, 250, 252]},
          styles: {
            font: 'helvetica',
            fontSize: 8.3,
            cellPadding: {top: 2.5, right: 2.8, bottom: 2.5, left: 2.8},
            textColor: [30, 41, 59],
            lineColor: [226, 232, 240],
            lineWidth: 0.15,
          },
          headStyles: {
            fillColor: secColor,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 7.8,
          },
          columnStyles: {
            0: {cellWidth: 'auto', halign: 'left'},
            1: {cellWidth: 22, halign: 'right'},
            2: {cellWidth: 24, halign: 'center'},
          },
          head: [['Material (Descrição)', 'Qtd', 'Unid.']],
          body: grupo.materiais.map((item) => [
            item.descricao,
            formatQuantidadeBR(Number(item.quantidade || 0)),
            item.unidade || 'un',
          ]),
          didParseCell: (data) => {
            if (data.section === 'head') {
              if (data.column.index === 1) data.cell.styles.halign = 'right';
              if (data.column.index === 2) data.cell.styles.halign = 'center';
            }
          },
        });
      }

      y = getTableBottomY(y) + 4.5;
    }

    // 2c. Mão de obra por último, com conta visível ("6 m² × R$ 125,00 = R$ 750,00")
    if (grupo.maoDeObra.length > 0) {
      ensureSpace(22);

      autoTable(doc, {
        startY: y,
        margin: {left: margin, right: margin, top: HEADER_TOP_NEXT, bottom: 24},
        theme: 'striped',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        alternateRowStyles: {fillColor: [248, 250, 252]},
        styles: {
          font: 'helvetica',
          fontSize: 8.3,
          cellPadding: {top: 2.5, right: 2.8, bottom: 2.5, left: 2.8},
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.15,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.8,
        },
        columnStyles: {
          0: {cellWidth: 'auto', halign: 'left'},
          1: {cellWidth: 64, halign: 'right'},
          2: {cellWidth: 28, halign: 'right', fontStyle: 'bold'},
        },
        head: [['Mão de Obra', 'Cálculo', 'Subtotal']],
        body: grupo.maoDeObra.map((item) => {
          const contaMO = formatarContaMaoObraItem(
            grupo.dados,
            item.quantidade,
            item.unidade,
            Number(item.preco_unitario || 0),
          );
          const calc = formatItemCalculo(
            item.quantidade,
            item.unidade,
            Number(item.preco_unitario || 0),
          );
          return [item.descricao, contaMO || calc.contaCompleta, calc.subtotalFormatado];
        }),
        foot: [[
          {content: `Subtotal Mão de Obra — ${grupo.nome}`, colSpan: 2, styles: {halign: 'left'}},
          {content: formatCurrency(grupo.subtotalMaoObra), styles: {halign: 'right'}},
        ]],
        footStyles: {
          fillColor: [241, 245, 249],
          textColor: [17, 24, 39],
          fontStyle: 'bold',
          fontSize: 8.2,
        },
        didParseCell: (data) => {
          if (data.section === 'head' && (data.column.index === 1 || data.column.index === 2)) {
            data.cell.styles.halign = 'right';
          }
        },
      });

      y = getTableBottomY(y) + 2;
    }

    // Linha de Subtotal consolidado da seção
    ensureSpace(10);
    doc.setDrawColor(secBorder[0], secBorder[1], secBorder[2]);
    doc.setLineWidth(0.35);
    doc.line(margin, y + 1, pageWidth - margin, y + 1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(secDark[0], secDark[1], secDark[2]);
    doc.text(`Subtotal da seção (${grupo.nome})`, margin + 1, y + 5.8);
    doc.setTextColor(secColor[0], secColor[1], secColor[2]);
    doc.text(formatCurrency(subtotalVisivel), pageWidth - margin - 1, y + 5.8, {
      align: 'right',
    });

    y += 11;
  });

  // =========================================================================
  // 3. RESUMO FINAL EM CARTÃO DESTACADO
  // =========================================================================
  const totalMateriaisCalc = round2(
    grupos.reduce((acc, g) => acc + g.subtotalMateriais, 0),
  );
  const totalMaoDeObraCalc = round2(
    grupos.reduce((acc, g) => acc + g.subtotalMaoObra, 0),
  );
  const totalGeralCalc = round2(totalMateriaisCalc + totalMaoDeObraCalc);
  const totalVisivel = opcoes.mostrarPrecosMateriais ? totalGeralCalc : totalMaoDeObraCalc;

  const qtdMatComPrecoTotal = grupos.reduce((acc, g) => acc + g.qtdMateriaisComPreco, 0);
  const qtdMatSemPrecoTotal = grupos.reduce((acc, g) => acc + g.qtdMateriaisSemPreco, 0);
  const totalMatInfo = formatSubtotalMateriais(
    totalMateriaisCalc,
    qtdMatComPrecoTotal,
    qtdMatSemPrecoTotal,
  );

  const temEntrada =
    typeof orcamento.entrada_percentual === 'number' &&
    orcamento.entrada_percentual > 0 &&
    orcamento.entrada_percentual < 100;
  const valorEntrada = temEntrada
    ? round2(totalVisivel * ((orcamento.entrada_percentual as number) / 100))
    : 0;
  const valorRestante = temEntrada ? round2(totalVisivel - valorEntrada) : 0;

  const linhasResumoTopo = opcoes.mostrarPrecosMateriais ? 2 : 1;
  const alturaTopoCard = 6 + linhasResumoTopo * 6;
  const alturaTotalBar = 15;
  const alturaEntradaBar = temEntrada ? 10.5 : 0;
  const summaryCardH = alturaTopoCard + alturaTotalBar + alturaEntradaBar + 3;

  ensureSpace(summaryCardH + 6);

  doc.setFillColor(accentSoft[0], accentSoft[1], accentSoft[2]);
  doc.setDrawColor(accentBorder[0], accentBorder[1], accentBorder[2]);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, y, contentWidth, summaryCardH, 2.5, 2.5, 'FD');

  let sy = y + 6.5;
  doc.setFontSize(9.2);
  if (opcoes.mostrarPrecosMateriais) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text('Total de materiais', margin + 6, sy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    const matLabel = totalMatInfo.complemento
      ? `${totalMatInfo.texto} (${totalMatInfo.complemento})`
      : totalMatInfo.texto;
    doc.text(matLabel, pageWidth - margin - 6, sy, {align: 'right'});
    sy += 6;
  }

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('Total de mão de obra', margin + 6, sy);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(17, 24, 39);
  doc.text(formatCurrency(totalMaoDeObraCalc), pageWidth - margin - 6, sy, {align: 'right'});
  sy += 5.5;

  // Faixa de TOTAL GERAL em fonte grande
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.roundedRect(margin + 3.5, sy, contentWidth - 7, alturaTotalBar, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    opcoes.mostrarPrecosMateriais ? 'TOTAL GERAL' : 'TOTAL GERAL (MÃO DE OBRA)',
    margin + 8,
    sy + 9.6,
  );
  doc.setFontSize(15.5);
  doc.text(formatCurrency(totalVisivel), pageWidth - margin - 8, sy + 10.2, {
    align: 'right',
  });
  sy += alturaTotalBar + 1.5;

  if (temEntrada) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(accentDark[0], accentDark[1], accentDark[2]);
    const pctFmt = formatQuantidadeBR(orcamento.entrada_percentual as number);
    doc.text(
      `Entrada (${pctFmt}%): ${formatCurrency(valorEntrada)}`,
      margin + 6,
      sy + 5.8,
    );
    doc.text(
      `Restante: ${formatCurrency(valorRestante)}`,
      pageWidth - margin - 6,
      sy + 5.8,
      {align: 'right'},
    );
  }

  y += summaryCardH + 6;

  // =========================================================================
  // 4. FORMAS DE PAGAMENTO E PIX (opcional)
  // =========================================================================
  const formasAtivas = opcoes.incluirFormasPagamentoPix
    ? (formasPagamento || []).filter((f) => f.ativo)
    : [];

  if (formasAtivas.length > 0) {
    const linhasFormas: {titulo: string; detalhe: string}[] = [];

    for (const forma of formasAtivas) {
      const d = forma.detalhes || {};
      if (forma.tipo === 'pix') {
        const tipoChave = String(d.tipo_chave || 'cpf') as TipoChavePix;
        const chave = String(d.chave || '');
        const info = chave
          ? `${labelTipoChavePix(tipoChave)}: ${formatarChavePixExibicao(tipoChave, chave)}`
          : '';
        linhasFormas.push({titulo: 'Pix', detalhe: info});
      } else if (forma.tipo === 'dinheiro') {
        linhasFormas.push({titulo: 'Dinheiro', detalhe: ''});
      } else if (forma.tipo === 'cartao_credito') {
        const maxP = Number(d.max_parcelas) || 0;
        const juros = String(d.observacao_juros || '').trim();
        const extra = [maxP > 0 ? `até ${maxP}x` : '', juros].filter(Boolean).join(' • ');
        linhasFormas.push({titulo: 'Cartão de crédito', detalhe: extra});
      } else if (forma.tipo === 'cartao_debito') {
        linhasFormas.push({titulo: 'Cartão de débito', detalhe: ''});
      } else if (forma.tipo === 'transferencia') {
        const parts = [
          d.banco ? `Banco: ${d.banco}` : '',
          d.agencia ? `Ag: ${d.agencia}` : '',
          d.conta ? `Conta: ${d.conta}` : '',
          d.titular ? `Titular: ${d.titular}` : '',
          d.documento ? `CPF/CNPJ: ${d.documento}` : '',
        ].filter(Boolean);
        linhasFormas.push({titulo: 'Transferência bancária', detalhe: parts.join(' • ')});
      } else if (forma.tipo === 'boleto') {
        linhasFormas.push({titulo: 'Boleto bancário', detalhe: ''});
      } else if (forma.tipo === 'outro') {
        const desc = String(d.descricao || '').trim();
        linhasFormas.push({titulo: 'Outro', detalhe: desc});
      }
    }

    if (linhasFormas.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: {left: margin, right: margin, top: HEADER_TOP_NEXT, bottom: 24},
        theme: 'plain',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: {
          font: 'helvetica',
          fontSize: 8.3,
          cellPadding: {top: 2.2, right: 3.5, bottom: 2.2, left: 3.5},
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [17, 24, 39],
          fontStyle: 'bold',
          fontSize: 8,
        },
        columnStyles: {
          0: {cellWidth: 42, fontStyle: 'bold', textColor: [17, 24, 39]},
          1: {cellWidth: 'auto', textColor: [71, 85, 105]},
        },
        head: [['FORMAS DE PAGAMENTO', 'DETALHES']],
        body: linhasFormas.map((lf) => [lf.titulo, lf.detalhe]),
      });

      y = getTableBottomY(y) + 5;
    }

    // Bloco Pix com QR Code + código copia e cola + chave + beneficiário
    const pixForma = formasAtivas.find((f) => f.tipo === 'pix');
    if (pixForma?.detalhes) {
      const d = pixForma.detalhes;
      const tipoChave = String(d.tipo_chave || 'cpf') as TipoChavePix;
      const chave = String(d.chave || '').trim();
      const nomeBeneficiario = String(d.nome_beneficiario || perfil?.nome_empresa || '').trim();
      const cidade = String(d.cidade || perfil?.cidade || '').trim();
      const valorPix = temEntrada ? valorEntrada : totalVisivel;

      const pixPayload = gerarCodigoPixEMV({
        tipoChave,
        chave,
        nomeBeneficiario,
        cidade,
        valor: valorPix > 0 ? valorPix : null,
        txid: numeroExibicao,
      });

      if (pixPayload) {
        try {
          const qrPixDataUrl = await gerarQrCodeDataUrl(pixPayload, 280);
          const infoX = margin + 45;
          const infoWidth = contentWidth - 49;
          const payloadLines = doc.splitTextToSize(pixPayload, infoWidth);
          const pixBoxH = Math.max(43, 30 + payloadLines.length * 3.0);

          ensureSpace(pixBoxH + 6);

          doc.setFillColor(accentSoft[0], accentSoft[1], accentSoft[2]);
          doc.setDrawColor(accentBorder[0], accentBorder[1], accentBorder[2]);
          doc.setLineWidth(0.35);
          doc.roundedRect(margin, y, contentWidth, pixBoxH, 2.2, 2.2, 'FD');

          doc.addImage(qrPixDataUrl, 'PNG', margin + 4, y + 4, 35, 35, undefined, 'FAST');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(accentDark[0], accentDark[1], accentDark[2]);
          doc.text(
            `PIX${temEntrada ? ` — Entrada (${formatQuantidadeBR(orcamento.entrada_percentual as number)}%)` : ''}`,
            infoX,
            y + 8,
          );

          doc.setFontSize(10.5);
          doc.setTextColor(accent[0], accent[1], accent[2]);
          doc.text(formatCurrency(valorPix), pageWidth - margin - 4.5, y + 8, {align: 'right'});

          let pixTextY = y + 13.5;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.2);
          doc.setTextColor(30, 41, 59);
          if (nomeBeneficiario) {
            doc.text(`Beneficiário: ${nomeBeneficiario}`, infoX, pixTextY);
            pixTextY += 4.3;
          }
          const chaveLinha = `${labelTipoChavePix(tipoChave)}: ${formatarChavePixExibicao(tipoChave, chave)}`;
          doc.text(cidade ? `${chaveLinha}   •   Cidade: ${cidade}` : chaveLinha, infoX, pixTextY);
          pixTextY += 5.2;

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.4);
          doc.setTextColor(71, 85, 105);
          doc.text('Pix copia e cola:', infoX, pixTextY);
          pixTextY += 3.5;

          doc.setFont('courier', 'normal');
          doc.setFontSize(6.6);
          doc.setTextColor(51, 65, 85);
          doc.text(payloadLines, infoX, pixTextY);

          y += pixBoxH + 6;
        } catch {
          // Ignora falha ao gerar QR Code Pix
        }
      }
    }
  }

  // =========================================================================
  // 5. OBSERVAÇÕES E CONDIÇÕES DE PAGAMENTO (somente se existirem dados reais)
  // =========================================================================
  const condicoesTxt = orcamento.condicoes_pagamento?.trim() || '';
  const observacoesTxt = orcamento.observacoes?.trim() || '';
  if (condicoesTxt || observacoesTxt) {
    const blocosTexto: {titulo: string; texto: string}[] = [];
    if (condicoesTxt) blocosTexto.push({titulo: 'Condições de pagamento', texto: condicoesTxt});
    if (observacoesTxt) blocosTexto.push({titulo: 'Observações', texto: observacoesTxt});

    const linhasCalculadas: {titulo: string; linhas: string[]}[] = blocosTexto.map((b) => ({
      titulo: b.titulo,
      linhas: doc.splitTextToSize(b.texto, contentWidth - 10),
    }));
    const alturaObs =
      8 + linhasCalculadas.reduce((acc, b) => acc + 4.8 + b.linhas.length * 4.0 + 2.5, 0);

    ensureSpace(alturaObs + 6);

    doc.setFillColor(249, 250, 251);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, alturaObs, 2, 2, 'FD');

    let oy = y + 6.5;
    linhasCalculadas.forEach((b) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(17, 24, 39);
      doc.text(b.titulo, margin + 5, oy);
      oy += 4.5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      doc.text(b.linhas, margin + 5, oy);
      oy += b.linhas.length * 4.0 + 3;
    });

    y += alturaObs + 6;
  }

  // =========================================================================
  // 6. RODAPÉ DE FECHAMENTO: QR Code aprovação online + assinatura da empresa
  // =========================================================================
  const hasApprovalQr = Boolean(publicUrl);
  const hasSignature = Boolean(perfil?.nome_empresa?.trim());

  if (hasApprovalQr || hasSignature) {
    const closingH = hasApprovalQr ? 30 : 18;
    ensureSpace(closingH + 4);

    if (hasApprovalQr) {
      let qrLinkDataUrl: string | null = null;
      try {
        qrLinkDataUrl = await gerarQrCodeDataUrl(publicUrl, 220);
      } catch {
        qrLinkDataUrl = null;
      }

      const qrSize = 23;
      const boxW = hasSignature ? contentWidth * 0.58 : contentWidth;

      doc.setFillColor(249, 250, 251);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, y, boxW, 27, 2, 2, 'FD');

      if (qrLinkDataUrl) {
        doc.addImage(qrLinkDataUrl, 'PNG', margin + 2.5, y + 2, qrSize, qrSize, undefined, 'FAST');
      }

      const lx = margin + (qrLinkDataUrl ? qrSize + 6 : 5);
      const maxLinkW = boxW - (lx - margin) - 4;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text('Aprovar este orçamento online', lx, y + 9);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      const urlLines = doc.splitTextToSize(publicUrl, maxLinkW);
      doc.textWithLink(urlLines[0] || publicUrl, lx, y + 14.5, {url: publicUrl});
      if (urlLines[1]) {
        doc.text(urlLines[1], lx, y + 18.2);
      }
    }

    if (hasSignature) {
      const sigW = hasApprovalQr ? contentWidth * 0.36 : 76;
      const sigX = hasApprovalQr ? pageWidth - margin - sigW : (pageWidth - sigW) / 2;
      const sigLineY = y + (hasApprovalQr ? 18 : 11);

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.line(sigX, sigLineY, sigX + sigW, sigLineY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      doc.text(perfil!.nome_empresa.trim(), sigX + sigW / 2, sigLineY + 4.5, {
        align: 'center',
      });
    }

    y += closingH;
  }

  // =========================================================================
  // 7. CABEÇALHO REPETIDO E RODAPÉ "Página X de Y" EM TODAS AS PÁGINAS
  // =========================================================================
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);

    // Faixa fina com a cor de destaque no topo
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 0, pageWidth, 2.8, 'F');

    if (i === 1) {
      // Cabeçalho completo na página 1
      let textLeftX = margin;
      if (logoImg) {
        try {
          drawFittedImage(doc, logoImg, margin, 7.5, 24, 22);
          textLeftX = margin + 28;
        } catch {
          // Ignora imagem incompatível
        }
      }

      if (perfil?.nome_empresa?.trim()) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13.5);
        doc.setTextColor(17, 24, 39);
        const empLines = doc.splitTextToSize(perfil.nome_empresa.trim(), contentWidth * 0.45);
        doc.text(empLines[0] || '', textLeftX, 16.5);
      }

      // Direita: Número, emissão e validade
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text(tituloNumeroOrcamento, pageWidth - margin, 14.5, {align: 'right'});

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(71, 85, 105);
      doc.text(`Emissão: ${dataEmissao}`, pageWidth - margin, 20.5, {align: 'right'});
      if (validadeDias && dataValidade) {
        doc.text(
          `Validade: ${dataValidade} (${validadeDias} ${validadeDias === 1 ? 'dia' : 'dias'})`,
          pageWidth - margin,
          25.5,
          {align: 'right'},
        );
      }

      // Faixa fina divisória com cor de destaque
      doc.setDrawColor(accent[0], accent[1], accent[2]);
      doc.setLineWidth(0.6);
      doc.line(margin, 33, pageWidth - margin, 33);
    } else {
      // Cabeçalho compacto repetido nas páginas seguintes
      let textLeftX = margin;
      if (logoImg) {
        try {
          drawFittedImage(doc, logoImg, margin, 6.5, 12, 11);
          textLeftX = margin + 15;
        } catch {
          // Ignora
        }
      }

      if (perfil?.nome_empresa?.trim()) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.8);
        doc.setTextColor(17, 24, 39);
        doc.text(perfil.nome_empresa.trim(), textLeftX, 13.5);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text(tituloNumeroOrcamento, pageWidth - margin, 11.2, {align: 'right'});

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(100, 116, 139);
      const validadeCompacta =
        validadeDias && dataValidade ? `  •  Validade: ${dataValidade}` : '';
      doc.text(`Emissão: ${dataEmissao}${validadeCompacta}`, pageWidth - margin, 16, {
        align: 'right',
      });

      doc.setDrawColor(accent[0], accent[1], accent[2]);
      doc.setLineWidth(0.5);
      doc.line(margin, 21, pageWidth - margin, 21);
    }

    // Rodapé com linha fina cinza e "Página X de Y"
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, FOOTER_LINE_Y, pageWidth - margin, FOOTER_LINE_Y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    const leftFooter = [perfil?.nome_empresa?.trim(), tituloNumeroOrcamento]
      .filter(Boolean)
      .join('  •  ');
    if (leftFooter) {
      doc.text(leftFooter, margin, FOOTER_LINE_Y + 6);
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - margin, FOOTER_LINE_Y + 6, {
      align: 'right',
    });
  }

  const fileName = formatOrcamentoPdfFilename(orcamento);
  const blob = doc.output('blob');
  return {blob, fileName, pageCount};
}

export function baixarBlobPdf(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function gerarOrcamentoPDF(
  orcamento: Orcamento,
  itens: ItemOrcamento[],
  perfil: Perfil | null,
  categorias: Categoria[],
  baseUrlOverride?: string,
  formasPagamento: FormaPagamento[] = [],
  opcoesOverride?: Partial<OpcoesPdfOrcamento>,
): Promise<ResultadoPdfOrcamento> {
  const res = await gerarOrcamentoPdfBlob(
    orcamento,
    itens,
    perfil,
    categorias,
    baseUrlOverride,
    formasPagamento,
    opcoesOverride,
  );
  baixarBlobPdf(res.blob, res.fileName);
  return res;
}
