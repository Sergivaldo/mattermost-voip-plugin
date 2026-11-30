import React from 'react';
import type {IconComponent} from './Icon';

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  Icon: IconComponent;
}

export default function IconButton({Icon, children, ...props}: Props): JSX.Element {
  return <button {...props} type="button"><Icon />{children}</button>;
}
