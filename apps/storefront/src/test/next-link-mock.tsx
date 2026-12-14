/* eslint-disable @typescript-eslint/no-unused-vars */
import type { AnchorHTMLAttributes, ReactNode } from 'react';
type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string | { pathname: string }; children?: ReactNode; prefetch?: boolean; scroll?: boolean; replace?: boolean };
export default function Link({ href, prefetch: _p, scroll: _s, replace: _r, children, ...rest }: Props) {
  return <a href={typeof href === 'string' ? href : href.pathname} {...rest}>{children}</a>;
}
