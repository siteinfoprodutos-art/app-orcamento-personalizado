import {
  formatarQuantidadeComUnidade,
  formatItemCalculo,
  formatSubtotalMateriais,
} from './format';
import type {ItemOrcamento} from '../types/orcamento';

export function formatMaterialsTextList(
  clienteNome: string,
  empresaNome: string,
  itens: ItemOrcamento[],
  mostrarPrecos = true,
  nomesCategorias?: Record<string, string>,
): string {
  const materiais = itens.filter((i) => i.tipo === 'material');
  let qtdComPreco = 0;
  let qtdSemPreco = 0;
  const totalMateriais = materiais.reduce((acc, item) => {
    if (item.preco_unitario === null || item.preco_unitario === undefined) {
      qtdSemPreco += 1;
      return acc;
    }
    qtdComPreco += 1;
    return acc + Number(item.quantidade || 0) * Number(item.preco_unitario || 0);
  }, 0);

  const formatLinha = (item: ItemOrcamento, index: number) => {
    if (!mostrarPrecos) {
      return `${index + 1}. ${item.descricao} — ${formatarQuantidadeComUnidade(item.quantidade, item.unidade)}`;
    }
    const calc = formatItemCalculo(item.quantidade, item.unidade, item.preco_unitario);
    return `${index + 1}. ${item.descricao} — ${calc.contaCompleta}`;
  };

  const categoriasPresentes = Array.from(
    new Set(
      materiais
        .map((m) => (m.categoria ? String(m.categoria).trim() : ''))
        .filter(Boolean),
    ),
  );

  const corpoLinhas: string[] = [];
  if (categoriasPresentes.length > 1) {
    for (const catId of categoriasPresentes) {
      const nomeCat =
        nomesCategorias?.[catId] ||
        catId.replace(/[_-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
      const itensCat = materiais.filter((m) => m.categoria === catId);
      corpoLinhas.push(`[${nomeCat.toUpperCase()}]`);
      itensCat.forEach((item, idx) => corpoLinhas.push(formatLinha(item, idx)));
      corpoLinhas.push('');
    }
    const semCat = materiais.filter((m) => !m.categoria || !String(m.categoria).trim());
    if (semCat.length > 0) {
      corpoLinhas.push('[OUTROS]');
      semCat.forEach((item, idx) => corpoLinhas.push(formatLinha(item, idx)));
    }
  } else {
    materiais.forEach((item, idx) => corpoLinhas.push(formatLinha(item, idx)));
  }

  const linhas = [
    `LISTA DE MATERIAIS`,
    `Empresa: ${empresaNome}`,
    `Cliente: ${clienteNome}`,
    `----------------------------------------`,
    ...corpoLinhas,
  ];

  if (mostrarPrecos) {
    const subInfo = formatSubtotalMateriais(totalMateriais, qtdComPreco, qtdSemPreco);
    linhas.push(`----------------------------------------`);
    linhas.push(
      `Total dos materiais: ${subInfo.texto}${subInfo.complemento ? ` (${subInfo.complemento})` : ''}`,
    );
  }

  return linhas.join('\n');
}

export async function copyMaterialsList(
  clienteNome: string,
  empresaNome: string,
  itens: ItemOrcamento[],
  mostrarPrecos = true,
  nomesCategorias?: Record<string, string>,
): Promise<boolean> {
  const texto = formatMaterialsTextList(
    clienteNome,
    empresaNome,
    itens,
    mostrarPrecos,
    nomesCategorias,
  );
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(texto);
    return true;
  }
  return false;
}

export function downloadMaterialsList(
  clienteNome: string,
  empresaNome: string,
  itens: ItemOrcamento[],
  mostrarPrecos = true,
  nomesCategorias?: Record<string, string>,
): void {
  const texto = formatMaterialsTextList(
    clienteNome,
    empresaNome,
    itens,
    mostrarPrecos,
    nomesCategorias,
  );
  const blob = new Blob([texto], {type: 'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = clienteNome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  link.href = url;
  link.download = `lista-materiais-${slug || 'cliente'}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
