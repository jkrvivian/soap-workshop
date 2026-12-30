import { useState } from "react";
import { api } from "../api";
import { Customer } from "../types/type";
import { useSave } from "../utils/useSave";
import { ErrorBox, Field, inputClass, primaryButton } from "./ui";

export function CustomerForm({
  customer,
  onFinish,
}: {
  customer: Customer | null;
  onFinish: (id: number) => void;
}) {
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [note, setNote] = useState(customer?.note ?? "");
  const { saving, error, save } = useSave(onFinish);
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          api.saveCustomer(customer?.id ?? null, {
            name,
            phone: phone.trim() || null,
            email: email.trim() || null,
            note: note || null,
          }),
        );
      }}
    >
      <Field label="姓名">
        <input
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-6">
        <Field label="電話">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="備註">
        <textarea
          rows={3}
          placeholder="例如：敏感肌、偏好無香"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputClass}
        />
      </Field>
      <ErrorBox error={error} />
      <button disabled={saving} className={`${primaryButton} w-full`}>
        儲存客戶
      </button>
    </form>
  );
}
