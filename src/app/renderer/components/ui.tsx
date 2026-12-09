import { useEffect, useRef, type ReactNode } from 'react';
import type { FeatureState } from '../../shared/snapshot.js';
import type { OpResult } from '../store.js';

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** Shown above a control group the current connection/state does not allow. */
export function DisabledNotice({ feature }: { feature: FeatureState | undefined }) {
  if (!feature || feature.enabled) return null;
  return (
    <p className="notice notice-muted" role="note">
      {feature.reason}
    </p>
  );
}

export function OpFeedback({ busy, result, onDismiss }: { busy?: string; result?: OpResult; onDismiss?: () => void }) {
  if (busy) {
    return (
      <p className="op op-busy" role="status" aria-live="polite">
        <span className="spinner" aria-hidden /> {busy}
      </p>
    );
  }
  if (!result) return null;
  if (result.kind === 'success') {
    return (
      <p className="op op-ok" role="status" aria-live="polite">
        {result.message}
        {onDismiss && <CloseButton onClick={onDismiss} />}
      </p>
    );
  }
  return (
    <div className="op op-error" role="alert">
      <strong>{result.error.message}</strong>
      {result.error.hint && <span className="hint">Dica: {result.error.hint}</span>}
      {onDismiss && <CloseButton onClick={onDismiss} />}
    </div>
  );
}

const CloseButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="link close" aria-label="Fechar" onClick={onClick}>
    ×
  </button>
);

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div className="backdrop" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <h2 id="dialog-title">{title}</h2>
        <div className="dialog-body">{children}</div>
        <div className="dialog-actions">
          <button type="button" ref={cancelRef} onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
