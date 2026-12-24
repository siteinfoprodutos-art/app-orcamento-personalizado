import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {agruparOrcamentoPorCategoria} from './dynamicFields';
import {
  buildPublicQuoteUrl,
  formatCurrency,
  formatDateBR,
  formatNumber,
  formatQuoteCode,
  formatValidityDateBR,
} from './format';
import type {Categoria, ItemOrcamento, Orcamento, Perfil} from '../types/orcamento';

async function loadImageAsDataUrl(
  url: string,
): Promise<{dataUrl: string; format: 'PNG' | 'JPEG'} | null> {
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

    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve({dataUrl: reader.result, format});
        } else {
          resolve(null);
        }
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function gerarOrcamentoPDF(
  orcamento: Orcamento,
  itens: ItemOrcamento[],
  perfil: Perfil | null,
  categorias: Categoria[],
  baseUrlOverride?: string,
): Promise<void> {
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  const grupos = agruparOrcamentoPorCategoria(
    orcamento.categoria,
    orcamento.dados_categoria,
    itens,
    categorias,
  );
  const categoriaNomeResumo = grupos.map((g) => g.nome).join(' + ');
  const mostrarPrecosMateriais = orcamento.mostrar_precos_materiais !== false;
  const codigoOrcamento = formatQuoteCode(orcamento.id);
  const dataEmissao = formatDateBR(orcamento.criado_em);
  const dataValidade = formatValidityDateBR(orcamento.criado_em, 15);

  const ensureSpace = (needed: number) => {
    if (y + needed > 268) {
      doc.addPage();
      y = 18;
    }
  };

  // Faixa superior em azul-petróleo
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  // Cabeçalho elegante com marca do profissional
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 32, 3, 3, 'FD');

  let textStartX = margin + 5;
  if (perfil?.logo_url) {
    const img = await loadImageAsDataUrl(perfil.logo_url);
    if (img) {
      try {
        doc.addImage(img.dataUrl, img.format, margin + 4.5, y + 4, 24, 24, undefined, 'FAST');
        textStartX = margin + 32;
      } catch {
        // Ignora imagem incompatível
      }
    }
  }

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(perfil?.nome_empresa || 'Profissional Responsável', textStartX, y + 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const docLine = perfil?.documento ? `CPF/CNPJ: ${perfil.documento}` : '';
  const phoneLine = perfil?.telefone ? `WhatsApp: ${perfil.telefone}` : '';
  const infoText = [docLine, phoneLine].filter(Boolean).join('   •   ');
  if (infoText) {
    doc.text(infoText, textStartX, y + 16);
  }
  const catLine = doc.splitTextToSize(`Serviços: ${categoriaNomeResumo}`, contentWidth * 0.55);
  doc.text(catLine[0] || '', textStartX, y + 22);

  // Bloco direito do cabeçalho: Número e Validade
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 118, 110);
  doc.text(`ORÇAMENTO ${codigoOrcamento}`, pageWidth - margin - 5, y + 9.5, {align: 'right'});

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Emissão: ${dataEmissao}`, pageWidth - margin - 5, y + 15.5, {align: 'right'});
  doc.text(`Válido até: ${dataValidade}`, pageWidth - margin - 5, y + 20.5, {align: 'right'});

  const statusLabel =
    orcamento.status === 'aprovado'
      ? 'APROVADO'
      : orcamento.status === 'recusado'
        ? 'RECUSADO'
        : 'AGUARDANDO APROVAÇÃO';
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(
    orcamento.status === 'aprovado' ? 5 : orcamento.status === 'recusado' ? 190 : 180,
    orcamento.status === 'aprovado' ? 150 : orcamento.status === 'recusado' ? 18 : 83,
    orcamento.status === 'aprovado' ? 105 : orcamento.status === 'recusado' ? 60 : 9,
  );
  doc.text(statusLabel, pageWidth - margin - 5, y + 26, {align: 'right'});

  y += 39;

  // Bloco de Dados do Cliente
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 16, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('CLIENTE', margin + 4.5, y + 5.5);
  doc.text('TELEFONE / WHATSAPP', margin + contentWidth * 0.56, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text(orcamento.cliente_nome, margin + 4.5, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(orcamento.cliente_telefone, margin + contentWidth * 0.56, y + 12);

  y += 23;

  // Renderiza cada categoria agrupada com especificações, serviços, materiais e subtotal
  grupos.forEach((grupo, grupoIdx) => {
    ensureSpace(34);

    const subtotalVisivel = mostrarPrecosMateriais ? grupo.subtotalTotal : grupo.subtotalMaoObra;

    // Faixa título da categoria
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(153, 246, 228);
    doc.roundedRect(margin, y, contentWidth, 10, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(19, 78, 74);
    doc.text(`${grupoIdx + 1}. ${grupo.nome.toUpperCase()}`, margin + 4, y + 6.7);

    doc.setFontSize(9.5);
    doc.text(
      `Subtotal: ${formatCurrency(subtotalVisivel)}`,
      pageWidth - margin - 4,
      y + 6.7,
      {align: 'right'},
    );
    y += 14;

    // Especificações da categoria
    if (grupo.camposResumo.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: {left: margin, right: margin},
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 2.6,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [17, 24, 39],
          fontStyle: 'bold',
        },
        head: [['Especificação', 'Informação']],
        body: grupo.camposResumo.map((item) => [
          item.label,
          item.linhasGrupo ? item.linhasGrupo.join('\n') : item.valorFormatado,
        ]),
      });

      y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 5;
    }

    // Serviços / Mão de Obra da categoria
    if (grupo.maoDeObra.length > 0) {
      ensureSpace(22);
      autoTable(doc, {
        startY: y,
        margin: {left: margin, right: margin},
        theme: 'striped',
        styles: {fontSize: 8.8, cellPadding: 2.6, textColor: [30, 41, 59]},
        headStyles: {fillColor: [17, 24, 39], textColor: [255, 255, 255], fontStyle: 'bold'},
        head: [['Serviço / Mão de Obra', 'Qtd.', 'Un.', 'Valor Unit.', 'Subtotal']],
        body: grupo.maoDeObra.map((item) => {
          const unit = Number(item.preco_unitario || 0);
          const sub =
            item.subtotal !== null && item.subtotal !== undefined
              ? Number(item.subtotal)
              : Number(item.quantidade || 0) * unit;
          return [
            item.descricao,
            formatNumber(item.quantidade, item.quantidade % 1 === 0 ? 0 : 2),
            item.unidade,
            formatCurrency(unit),
            formatCurrency(sub),
          ];
        }),
        foot: [
          [`Subtotal Mão de Obra (${grupo.nome})`, '', '', '', formatCurrency(grupo.subtotalMaoObra)],
        ],
        footStyles: {fillColor: [241, 245, 249], textColor: [17, 24, 39], fontStyle: 'bold'},
      });

      y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 5;
    }

    // Materiais da categoria
    if (grupo.materiais.length > 0) {
      ensureSpace(22);
      if (mostrarPrecosMateriais) {
        autoTable(doc, {
          startY: y,
          margin: {left: margin, right: margin},
          theme: 'striped',
          styles: {fontSize: 8.8, cellPadding: 2.6, textColor: [30, 41, 59]},
          headStyles: {fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold'},
          head: [['Material', 'Qtd.', 'Un.', 'Preço Unit.', 'Subtotal']],
          body: grupo.materiais.map((item) => {
            const semPreco = item.preco_unitario === null || item.preco_unitario === undefined;
            const sub =
              item.subtotal !== null && item.subtotal !== undefined
                ? Number(item.subtotal)
                : Number(item.quantidade || 0) * Number(item.preco_unitario || 0);
            return [
              item.descricao,
              formatNumber(item.quantidade, item.quantidade % 1 === 0 ? 0 : 2),
              item.unidade,
              semPreco ? 'Preço a consultar' : formatCurrency(Number(item.preco_unitario)),
              semPreco ? 'Preço a consultar' : formatCurrency(sub),
            ];
          }),
          foot: [
            [
              `Subtotal Materiais (${grupo.nome})`,
              '',
              '',
              '',
              formatCurrency(grupo.subtotalMateriais),
            ],
          ],
          footStyles: {fillColor: [240, 253, 250], textColor: [15, 118, 110], fontStyle: 'bold'},
        });
      } else {
        autoTable(doc, {
          startY: y,
          margin: {left: margin, right: margin},
          theme: 'striped',
          styles: {fontSize: 8.8, cellPadding: 2.6, textColor: [30, 41, 59]},
          headStyles: {fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold'},
          head: [['Material', 'Quantidade', 'Unidade']],
          body: grupo.materiais.map((item) => [
            item.descricao,
            formatNumber(item.quantidade, item.quantidade % 1 === 0 ? 0 : 2),
            item.unidade,
          ]),
        });
      }

      y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 6;
    }

    if (grupo.maoDeObra.length === 0 && grupo.materiais.length === 0 && grupo.camposResumo.length === 0) {
      y += 4;
    } else {
      y += 3;
    }
  });

  // Resumo por categoria se houver mais de 1 categoria
  if (grupos.length > 1) {
    ensureSpace(22 + grupos.length * 6);
    autoTable(doc, {
      startY: y,
      margin: {left: margin, right: margin},
      theme: 'plain',
      styles: {fontSize: 9, cellPadding: 2.2, textColor: [51, 65, 85]},
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [17, 24, 39],
        fontStyle: 'bold',
      },
      head: [['Resumo por Categoria', 'Mão de Obra', ...(mostrarPrecosMateriais ? ['Materiais'] : []), 'Subtotal']],
      body: grupos.map((g) => {
        const sub = mostrarPrecosMateriais ? g.subtotalTotal : g.subtotalMaoObra;
        return [
          g.nome,
          formatCurrency(g.subtotalMaoObra),
          ...(mostrarPrecosMateriais ? [formatCurrency(g.subtotalMateriais)] : []),
          formatCurrency(sub),
        ];
      }),
    });
    y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 6;
  }

  ensureSpace(42);

  // Bloco de Total Geral em destaque
  const totalVisivel = mostrarPrecosMateriais
    ? orcamento.valor_total
    : orcamento.total_mao_obra;

  doc.setFillColor(15, 118, 110);
  doc.roundedRect(margin, y, contentWidth, 18, 2.5, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(240, 253, 250);
  doc.text(
    mostrarPrecosMateriais ? 'VALOR TOTAL DO ORÇAMENTO' : 'VALOR TOTAL DA MÃO DE OBRA',
    margin + 5,
    y + 11.2,
  );

  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(formatCurrency(totalVisivel), pageWidth - margin - 5, y + 11.5, {
    align: 'right',
  });

  y += 24;

  // Espaço dedicado para observações e condições de pagamento
  const textoObs = orcamento.observacoes?.trim()
    ? orcamento.observacoes.trim()
    : `Orçamento válido até ${dataValidade}. Condições de pagamento e prazo de início a combinar após aprovação pelo cliente.`;
  const obsLines = doc.splitTextToSize(textoObs, contentWidth - 10);
  const obsHeight = Math.max(22, obsLines.length * 4.8 + 12);

  ensureSpace(obsHeight + 6);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, obsHeight, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Observações e Condições de Pagamento', margin + 5, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(obsLines, margin + 5, y + 12.5);

  // Rodapé em todas as páginas
  const publicUrl = buildPublicQuoteUrl(orcamento.token_publico, baseUrlOverride);
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 278, pageWidth - margin, 278);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Aprovação online: ${publicUrl}`, margin, 284);
    doc.text(
      `Orçamento ${codigoOrcamento} · Pág. ${i}/${pageCount}`,
      pageWidth - margin,
      284,
      {align: 'right'},
    );
  }

  const slug = orcamento.cliente_nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  doc.save(`orcamento-${slug || orcamento.id.slice(0, 8)}.pdf`);
}
