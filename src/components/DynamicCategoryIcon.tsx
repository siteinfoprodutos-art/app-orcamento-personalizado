import {
  Briefcase,
  Droplets,
  Hammer,
  Layers,
  PaintRoller,
  Paintbrush,
  Ruler,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';

interface DynamicCategoryIconProps {
  icone?: string | null;
  className?: string;
}

export function DynamicCategoryIcon({icone, className = 'w-5 h-5'}: DynamicCategoryIconProps) {
  const raw = (icone || '').trim();
  if (!raw) {
    return <Briefcase className={className} />;
  }

  // Se vier emoji diretamente no campo icone do banco
  if (!/^[a-z0-9_-]+$/i.test(raw)) {
    return (
      <span className={`inline-flex items-center justify-center leading-none ${className}`} aria-hidden="true">
        {raw}
      </span>
    );
  }

  const key = raw.toLowerCase().replace(/[\s_]+/g, '-');
  if (key.includes('paint-roller') || key.includes('rolo') || key.includes('pintura')) {
    return <PaintRoller className={className} />;
  }
  if (key.includes('paintbrush') || key.includes('brush') || key.includes('pincel')) {
    return <Paintbrush className={className} />;
  }
  if (key.includes('zap') || key.includes('bolt') || key.includes('eletric') || key.includes('raio')) {
    return <Zap className={className} />;
  }
  if (key.includes('droplet') || key.includes('water') || key.includes('hidraul') || key.includes('agua')) {
    return <Droplets className={className} />;
  }
  if (key.includes('hammer') || key.includes('martelo') || key.includes('alvenaria')) {
    return <Hammer className={className} />;
  }
  if (key.includes('layers') || key.includes('brick') || key.includes('wall')) {
    return <Layers className={className} />;
  }
  if (key.includes('ruler') || key.includes('regua')) {
    return <Ruler className={className} />;
  }
  if (key.includes('sparkles') || key.includes('limpeza')) {
    return <Sparkles className={className} />;
  }
  if (key.includes('wrench') || key.includes('chave') || key.includes('tool')) {
    return <Wrench className={className} />;
  }
  return <Briefcase className={className} />;
}
