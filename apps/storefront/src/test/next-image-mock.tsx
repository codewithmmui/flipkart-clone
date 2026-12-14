/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */
import type { ImgHTMLAttributes } from 'react';
type Props = ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; priority?: boolean; unoptimized?: boolean; quality?: number; placeholder?: string };
export default function Image({ fill: _f, priority: _p, unoptimized: _u, quality: _q, placeholder: _ph, ...rest }: Props) {
  return <img {...rest} />;
}
