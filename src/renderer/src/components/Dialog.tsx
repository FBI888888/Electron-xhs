import { useEffect, useRef, type ReactNode } from 'react'

export const Dialog = ({
  open,
  title,
  children,
  footer,
  onClose,
  dismissible = true
}: {
  open: boolean
  title: string
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  dismissible?: boolean
}) => {
  const backdropPressedRef = useRef(false)

  useEffect(() => {
    if (!open || !dismissible) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, dismissible, onClose])

  if (!open) return null
  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        backdropPressedRef.current = event.target === event.currentTarget
      }}
      onMouseUp={(event) => {
        if (dismissible && backdropPressedRef.current && event.target === event.currentTarget) {
          onClose()
        }
        backdropPressedRef.current = false
      }}
    >
      <section className="dialog" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <header className="dialog__header">
          <h2>{title}</h2>
          {dismissible && <button type="button" aria-label="关闭" onClick={onClose}>×</button>}
        </header>
        <div className="dialog__body">{children}</div>
        {footer && <footer className="dialog__footer">{footer}</footer>}
      </section>
    </div>
  )
}
