import React from 'react';

export interface IconProps {className?: string}
export type IconComponent = React.ComponentType<IconProps>;

export default function Icon({name, className = ''}: IconProps & {name: string}): JSX.Element {
  return <i className={`icon icon-${name}${className ? ` ${className}` : ''}`} aria-hidden="true" />;
}
