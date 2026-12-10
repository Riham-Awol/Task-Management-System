"use client";
import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, NativeSelect, Label, Checkbox } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/components/app/use-action";
import { cn } from "@/lib/utils";

/**
 * Config-driven form (React Hook Form + Zod) that submits to a server action.
 * fields: [{ name, label, type, options:[{value,label}], placeholder, help, col: 1|2, required, hidden, rows }]
 * Types: text, email, password, textarea, number, money, date, datetime, select,
 *        multiselect, checkbox, color, tags, hidden
 */
export function EntityForm({ fields, schema, defaultValues = {}, action, orgSlug, submitLabel = "Save", successMessage = "Saved", onSuccess, transform, cancel, className, variant = "default", afterFields }) {
  const auth = variant === "auth";
  const { run, pending } = useAction();
  const form = useForm({
    defaultValues,
    resolver: schema ? zodResolver(schema, undefined, { raw: true }) : undefined,
    mode: "onSubmit",
  });
  const { register, handleSubmit, formState: { errors }, control, watch } = form;
  const values = watch();

  const onSubmit = handleSubmit(async (raw) => {
    const input = transform ? transform(raw) : raw;
    const res = await run(action, orgSlug, input, { success: successMessage });
    if (res?.ok) await onSuccess?.(res.data, form);
    else if (res?.fieldErrors) for (const [k, v] of Object.entries(res.fieldErrors)) form.setError(k, { message: v });
  });

  return (
    <form onSubmit={onSubmit} className={cn(auth ? "space-y-3" : "space-y-4", className)} noValidate>
      <div className={cn("grid grid-cols-1 sm:grid-cols-2", auth ? "gap-3" : "gap-4")}>
        {fields.filter((f) => !(typeof f.hidden === "function" ? f.hidden(values) : f.hidden)).map((f) => (
          <Field key={f.name} f={f} register={register} control={control} error={getErr(errors, f.name)} auth={auth} />
        ))}
      </div>
      {afterFields}
      <div className={auth ? "pt-1" : "flex justify-end gap-2 border-t pt-4"}>
        {cancel}
        <Button type="submit" disabled={pending} size={auth ? "lg" : "default"} className={auth ? "h-11 w-full rounded-xl text-[15px]" : undefined}>
          {pending && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

const AUTH_INPUT = "h-11 rounded-xl border-transparent bg-muted px-4 shadow-none placeholder:text-muted-foreground/80 focus-visible:border-primary/40 focus-visible:bg-white";

function PasswordInput({ className, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? "text" : "password"} className={cn("pr-11", className)} {...props} />
      <button type="button" onClick={() => setShow((v) => !v)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-navy" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function getErr(errors, name) {
  return name.split(".").reduce((o, k) => o?.[k], errors)?.message;
}

function Field({ f: field, register, control, error, auth }) {
  // Auth forms show labels as placeholders (labels stay for screen readers).
  const f = auth && !field.placeholder ? { ...field, placeholder: field.label } : field;
  const id = `f-${f.name}`;
  const span = f.col === 2 || ["textarea", "multiselect"].includes(f.type) ? "sm:col-span-2" : "";
  if (f.type === "hidden") return <input type="hidden" {...register(f.name)} />;
  if (f.type === "checkbox") {
    return (
      <div className={cn("flex items-start gap-2 pt-1", span)}>
        <Checkbox id={id} {...register(f.name)} className="mt-0.5" />
        <div>
          <Label htmlFor={id}>{f.label}</Label>
          {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
        </div>
      </div>
    );
  }
  let control_;
  switch (f.type) {
    case "textarea":
      control_ = <Textarea id={id} rows={f.rows || 4} placeholder={f.placeholder} {...register(f.name)} aria-invalid={!!error} />;
      break;
    case "select":
      control_ = (
        <NativeSelect id={id} {...register(f.name)} aria-invalid={!!error}>
          {f.placeholder !== false && <option value="">{f.placeholder || "— Select —"}</option>}
          {(f.options || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect>
      );
      break;
    case "multiselect":
      control_ = (
        <Controller
          control={control}
          name={f.name}
          render={({ field }) => <MultiSelect options={f.options || []} value={field.value || []} onChange={field.onChange} />}
        />
      );
      break;
    case "money":
      control_ = <Input id={id} inputMode="decimal" placeholder={f.placeholder || "0.00"} {...register(f.name)} aria-invalid={!!error} />;
      break;
    case "number":
      control_ = <Input id={id} type="number" step={f.step || "any"} min={f.min} max={f.max} placeholder={f.placeholder} {...register(f.name)} aria-invalid={!!error} />;
      break;
    case "date":
      control_ = <Input id={id} type="date" {...register(f.name)} aria-invalid={!!error} />;
      break;
    case "datetime":
      control_ = <Input id={id} type="datetime-local" {...register(f.name)} aria-invalid={!!error} />;
      break;
    case "color":
      control_ = <Input id={id} type="color" className="h-9 w-20 p-1" {...register(f.name)} />;
      break;
    case "password":
      control_ = <PasswordInput id={id} placeholder={f.placeholder} autoComplete={f.autoComplete} className={auth ? AUTH_INPUT : undefined} {...register(f.name)} aria-invalid={!!error} />;
      break;
    default:
      control_ = <Input id={id} type={f.type || "text"} placeholder={f.placeholder} autoComplete={f.autoComplete} className={auth ? AUTH_INPUT : undefined} {...register(f.name)} aria-invalid={!!error} />;
  }
  return (
    <div className={cn("space-y-1.5", span)}>
      <Label htmlFor={id} className={auth ? "sr-only" : undefined}>
        {f.label}
        {f.required && <span className="text-red-500"> *</span>}
      </Label>
      {control_}
      {f.help && !error && <p className="text-xs text-muted-foreground">{f.help}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function MultiSelect({ options, value, onChange }) {
  const [q, setQ] = useState("");
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="rounded-md border bg-white">
      {options.length > 6 && <input className="w-full border-b px-3 py-1.5 text-sm outline-none" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="max-h-40 overflow-y-auto p-1.5 scrollbar-thin">
        {shown.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">No options</p>}
        {shown.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
            <Checkbox checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            <span className="truncate">{o.label}</span>
          </label>
        ))}
      </div>
      {value.length > 0 && <div className="border-t px-3 py-1 text-xs text-muted-foreground">{value.length} selected</div>}
    </div>
  );
}

/** EntityForm inside a dialog. */
export function FormDialog({ trigger, title, description, wide, open: controlledOpen, onOpenChange, ...formProps }) {
  const [open, setOpen] = useState(false);
  const isOpen = controlledOpen ?? open;
  const setIsOpen = onOpenChange ?? setOpen;
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent title={title} description={description} wide={wide}>
        {isOpen && (
          <EntityForm
            {...formProps}
            cancel={<Button type="button" variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>}
            onSuccess={async (data, form) => {
              setIsOpen(false);
              await formProps.onSuccess?.(data, form);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
