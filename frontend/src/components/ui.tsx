import { ReactNode, useEffect, useRef } from "react";
import { AlertCircle, ChevronLeft, Plus } from "lucide-react";

export const inputClass =
  "w-full px-3 py-2 border border-stone-200 rounded-lg bg-white";

export const primaryButton =
  "flex items-center justify-center gap-2 bg-soap-wood text-white px-6 py-2.5 rounded-lg font-bold shadow hover:bg-soap-stone transition-all disabled:opacity-30";

export const secondaryButton =
  "flex items-center justify-center gap-2 px-4 py-2 border border-stone-200 rounded-lg text-sm font-bold bg-white hover:bg-stone-50 disabled:opacity-30";

export function PageHeader({
  title,
  subtitle,
  addLabel,
  onAdd,
  children,
}: {
  title: string;
  subtitle: string;
  addLabel?: string;
  onAdd?: () => void;
  /** Other buttons for the page. */
  children?: ReactNode;
}) {
  return (
    <div className="flex justify-between items-end gap-4">
      <div>
        <h1 className="text-2xl font-bold text-soap-stone">{title}</h1>
        <p className="text-soap-accent">{subtitle}</p>
      </div>
      {onAdd && (
        <button onClick={onAdd} className={`${primaryButton} shrink-0`}>
          <Plus size={18} /> {addLabel} (Alt+N)
        </button>
      )}
      {children && (
        <div className="flex flex-wrap justify-end gap-3">{children}</div>
      )}
    </div>
  );
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3"
    >
      <AlertCircle className="text-red-600 shrink-0" size={20} />
      <p className="text-red-600 font-medium">{error}</p>
    </div>
  );
}

export function Card({
  title,
  children,
}: {
  title?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden">
      {title && (
        <h2 className="px-6 py-4 bg-stone-50 border-b border-stone-200 font-bold">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-6 py-12 text-center text-soap-accent">{children}</p>;
}

/** A form page with a title and a way back. */
export function FormPage({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-soap-accent hover:text-soap-stone font-medium"
      >
        <ChevronLeft size={20} /> 返回列表 (Esc)
      </button>
      <Card title={title}>
        <div className="p-8">{children}</div>
      </Card>
    </div>
  );
}

/** A pop-up window over the page. Esc closes it. */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      className="m-auto w-full max-w-xl rounded-xl shadow-lg backdrop:bg-black/40"
    >
      <h2 className="px-8 py-4 bg-stone-50 border-b border-stone-200 font-bold">
        {title}
      </h2>
      {/* Closing the window itself puts the focus back where it was. */}
      <div className="p-8">{children(() => ref.current?.close())}</div>
    </dialog>
  );
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-sm font-bold text-soap-stone mb-2">
        {label}
      </span>
      {children}
      {hint && (
        <span className="block text-xs text-soap-accent mt-1">{hint}</span>
      )}
    </label>
  );
}
