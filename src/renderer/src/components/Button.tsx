import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  icon?: ReactNode
  loading?: boolean
}

export const Button = ({
  variant = 'secondary',
  icon,
  loading = false,
  disabled,
  children,
  className = '',
  type = 'button',
  ...props
}: ButtonProps) => (
  <button
    type={type}
    disabled={disabled || loading}
    className={`button button--${variant} ${className}`}
    {...props}
  >
    {loading ? <LoaderCircle size={15} className="spin" /> : icon}
    <span>{children}</span>
  </button>
)
