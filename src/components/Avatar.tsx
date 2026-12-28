import { useState } from 'react';
import type { MemberId } from '../types';

interface AvatarProps {
  member: MemberId;
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md';
  onHeader?: boolean;
}

export function Avatar({ member, name, src, size = 'md', onHeader = false }: AvatarProps) {
  const [broken, setBroken] = useState(false);
  const initial = (name || (member === 'alisa' ? 'А' : 'Ж')).slice(0, 1).toUpperCase();
  const px = size === 'xs' ? 22 : size === 'sm' ? 28 : 40;
  const showImg = Boolean(src && !broken);

  return (
    <span
      className={`avatar avatar-${size} avatar-${member}${onHeader ? ' avatar-on-header' : ''}`}
      aria-hidden="true"
    >
      {showImg ? (
        <img
          src={src}
          alt=""
          width={px}
          height={px}
          decoding="async"
          onError={() => setBroken(true)}
        />
      ) : (
        <span>{initial}</span>
      )}
    </span>
  );
}
