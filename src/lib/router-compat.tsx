// Minimal wouter-compatible API (Link, Route, Switch, useLocation) backed by TanStack Router,
// so the imported Satoshi Wallet App.tsx runs unchanged apart from its import path.
import { useRouter, useRouterState } from '@tanstack/react-router';
import {
  Children,
  isValidElement,
  type AnchorHTMLAttributes,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from 'react';

export function useLocation(): [string, (to: string) => void] {
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return [pathname, (to: string) => router.history.push(to)];
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string };

export function Link({ href, onClick, target, ...rest }: LinkProps) {
  const router = useRouter();
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (target && target !== '_self')
    ) return;
    event.preventDefault();
    router.history.push(href);
  }
  return <a href={href} target={target} onClick={handleClick} {...rest} />;
}

type RouteProps = { path?: string; component?: ComponentType; children?: ReactNode };

export function Route({ component: Component, children }: RouteProps) {
  return Component ? <Component /> : <>{children}</>;
}

export function Switch({ children }: { children: ReactNode }) {
  const [pathname] = useLocation();
  const match = Children.toArray(children).find(
    (child) => isValidElement<RouteProps>(child) && (child.props.path === undefined || child.props.path === pathname),
  );
  return match ?? null;
}
