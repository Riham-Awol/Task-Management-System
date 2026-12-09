/** Map custom field definitions to EntityForm field configs (stored under customFields.<key>). */
export function customFieldInputs(defs = []) {
  return defs.map((d) => {
    const base = { name: `customFields.${d.key}`, label: d.label, required: d.required };
    switch (d.type) {
      case "NUMBER": return { ...base, type: "number" };
      case "DATE": return { ...base, type: "date" };
      case "SELECT": return { ...base, type: "select", options: d.options.map((o) => ({ value: o, label: o })) };
      case "CHECKBOX": return { ...base, type: "checkbox" };
      default: return { ...base, type: "text" };
    }
  });
}

export function formatCustomValue(def, v) {
  if (v === undefined || v === null || v === "") return "—";
  if (def.type === "CHECKBOX") return v ? "Yes" : "No";
  return String(v);
}
