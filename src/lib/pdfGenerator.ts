import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatarDadosCategoriaParaExibicao,
  obterNomeCategoriaPorLista,
} from './dynamicFields';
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

  const categoriaObj = categorias.find((c) => c.id === orcamento.categoria);
  const categoriaNome = obterNomeCategoriaPorLista(orcamento.categoria, categorias);
  const mostrarPrecosMateriais = orcamento.mostrar_precos_materiais !== false;
  const codigoOrcamento = formatQuoteCode(orcamento.id);
  const dataEmissao = formatDateBR(orcamento.criado_em);
  const dataValidade = formatValidityDateBR(orcamento.criado_em, 15);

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
  doc.text(`Categoria: ${categoriaNome}`, textStartX, y + 22);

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

  // Especificações dinâmicas da categoria
  const camposResumo = formatarDadosCategoriaParaExibicao(
    orcamento.dados_categoria,
    categoriaObj,
  );
  if (camposResumo.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 24, 39);
    doc.text(`Especificações Técnicas — ${categoriaNome}`, margin, y);
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: {left: margin, right: margin},
      theme: 'grid',
      styles: {
        fontSize: 8.5,
        cellPadding: 2.8,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [17, 24, 39],
        fontStyle: 'bold',
      },
      head: [['Item', 'Detalhamento']],
      body: camposResumo.map((item) => [
        item.label,
        item.linhasGrupo ? item.linhasGrupo.join('\n') : item.valorFormatado,
      ]),
    });

    y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 8;
  }

  // Tabela 1: Mão de Obra / Serviços
  const maoDeObra = itens.filter((i) => i.tipo === 'mao_de_obra');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text('1. Serviços e Mão de Obra', margin, y);
  y += 3.5;

  autoTable(doc, {
    startY: y,
    margin: {left: margin, right: margin},
    theme: 'striped',
    styles: {fontSize: 9, cellPadding: 3, textColor: [30, 41, 59]},
    headStyles: {fillColor: [17, 24, 39], textColor: [255, 255, 255], fontStyle: 'bold'},
    head: [['Descrição do Serviço', 'Qtd.', 'Un.', 'Valor Unit.', 'Subtotal']],
    body:
      maoDeObra.length > 0
        ? maoDeObra.map((item) => {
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
          })
        : [['Serviço', '-', '-', '-', formatCurrency(orcamento.total_mao_obra)]],
    foot: [['Subtotal de Mão de Obra', '', '', '', formatCurrency(orcamento.total_mao_obra)]],
    footStyles: {fillColor: [241, 245, 249], textColor: [17, 24, 39], fontStyle: 'bold'},
  });

  y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 8;

  // Tabela 2: Materiais
  const materiais = itens.filter((i) => i.tipo === 'material');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text('2. Lista de Materiais', margin, y);
  y += 3.5;

  if (mostrarPrecosMateriais) {
    autoTable(doc, {
      startY: y,
      margin: {left: margin, right: margin},
      theme: 'striped',
      styles: {fontSize: 9, cellPadding: 3, textColor: [30, 41, 59]},
      headStyles: {fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold'},
      head: [['Material', 'Qtd.', 'Un.', 'Preço Unit.', 'Subtotal']],
      body:
        materiais.length > 0
          ? materiais.map((item) => {
              const semPreco =
                item.preco_unitario === null || item.preco_unitario === undefined;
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
            })
          : [['Nenhum material listado', '-', '-', '-', formatCurrency(0)]],
      foot: [
        [
          'Subtotal dos materiais com preço',
          '',
          '',
          '',
          formatCurrency(orcamento.total_materiais),
        ],
      ],
      footStyles: {fillColor: [240, 253, 250], textColor: [15, 118, 110], fontStyle: 'bold'},
    });
  } else {
    autoTable(doc, {
      startY: y,
      margin: {left: margin, right: margin},
      theme: 'striped',
      styles: {fontSize: 9, cellPadding: 3, textColor: [30, 41, 59]},
      headStyles: {fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold'},
      head: [['Material', 'Quantidade', 'Unidade']],
      body:
        materiais.length > 0
          ? materiais.map((item) => [
              item.descricao,
              formatNumber(item.quantidade, item.quantidade % 1 === 0 ? 0 : 2),
              item.unidade,
            ])
          : [['Nenhum material listado', '-', '-']],
    });
  }

  y = ((doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || y) + 8;

  if (y > 225) {
    doc.addPage();
    y = 18;
  }

  // Bloco de Total em destaque
  const totalVisivel = mostrarPrecosMateriais
    ? orcamento.valor_total
    : orcamento.total_mao_obra;

  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.roundedRect(margin, y, contentWidth, 18, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(19, 78, 74);
  doc.text(
    mostrarPrecosMateriais ? 'VALOR TOTAL DO ORÇAMENTO' : 'VALOR TOTAL DA MÃO DE OBRA',
    margin + 5,
    y + 11.2,
  );

  doc.setFontSize(14);
  doc.setTextColor(15, 118, 110);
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

  if (y + obsHeight > 272) {
    doc.addPage();
    y = 18;
  }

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
