import {formatCurrency, formatNumber} from './format';
import type {ItemOrcamento} from '../types/orcamento';

export function formatMaterialsTextList(
  clienteNome: string,
  empresaNome: string,
  itens: ItemOrcamento[],
  mostrarPrecos = true,
): string {
  const materiais = itens.filter((i) => i.tipo === 'material');
  const totalMateriais = materiais.reduce((acc, item) => {
    if (item.preco_unitario === null || item.preco_unitario === undefined) return acc;
    const sub =
      item.subtotal !== null && item.subtotal !== undefined
        ? Number(item.subtotal)
        : Number(item.quantidade || 0) * Number(item.preco_unitario || 0);
    return acc + sub;
  }, 0);

  const linhasItens = materiais.map((item, index) => {
    const qtd = formatNumber(item.quantidade, item.quantidade % 1 === 0 ? 0 : 2);
    if (!mostrarPrecos) {
      return `${index + 1}. ${item.descricao} — ${qtd} ${item.unidade}`;
    }
    if (item.preco_unitario === null || item.preco_unitario === undefined) {
      return `${index + 1}. ${item.descricao} — ${qtd} ${item.unidade} · preço a consultar`;
    }
    const sub =
      item.subtotal !== null && item.subtotal !== undefined
        ? Number(item.subtotal)
        : Number(item.quantidade || 0) * Number(item.preco_unitario || 0);
    return `${index + 1}. ${item.descricao} — ${qtd} ${item.unidade} × ${formatCurrency(item.preco_unitario)} = ${formatCurrency(sub)}`;
  });

  const linhas = [
    `LISTA DE MATERIAIS`,
    `Empresa: ${empresaNome}`,
    `Cliente: ${clienteNome}`,
    `----------------------------------------`,
    ...linhasItens,
  ];

  if (mostrarPrecos) {
    linhas.push(`----------------------------------------`);
    linhas.push(`Total dos materiais com preço: ${formatCurrency(totalMateriais)}`);
  }

  return linhas.join('\n');
}

export async function copyMaterialsList(
  clienteNome: string,
  empresaNome: string,
  itens: ItemOrcamento[],
  mostrarPrecos = true,
): Promise<boolean> {
  const texto = formatMaterialsTextList(clienteNome, empresaNome, itens, mostrarPrecos);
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
): void {
  const texto = formatMaterialsTextList(clienteNome, empresaNome, itens, mostrarPrecos);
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
