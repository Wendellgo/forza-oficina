import React from 'react';
import { Wrench } from 'lucide-react';

/** Ícone do sistema. */
export function ZapFlowLogo({ size = 42, onClick, title = 'Oficina', className = '' }: { size?: number; onClick?: () => void; title?: string; className?: string; hero?: boolean }) {
  return (
    <span className={className} title={title} onClick={onClick} style={{ display: 'inline-grid', placeItems: 'center', width: size, height: size, borderRadius: size / 4, background: '#16181d', color: '#fff', flex: 'none' }}>
      <Wrench size={Math.round(size * 0.55)} />
    </span>
  );
}
