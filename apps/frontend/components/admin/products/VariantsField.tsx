"use client";

import { useId, useRef } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useWatch } from "react-hook-form";
import type { Control, FieldErrors, UseFormRegister, UseFormSetValue } from "react-hook-form";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { IconButton } from "./IconButton";
import { MAX_GROUPS, MAX_ITEMS, errorText, newGroup, newItem } from "./productForm";
import type { ProductOutput, ProductValues } from "./productForm";

interface FormProps {
  control: Control<ProductValues, unknown, ProductOutput>;
  register: UseFormRegister<ProductValues>;
  setValue: UseFormSetValue<ProductValues>;
  errors: FieldErrors<ProductValues>;
  /** Ids of groups and values that are switched off; they are kept but cannot be the default. */
  hiddenIds: Set<string>;
}

const itemGrid = "grid grid-cols-[minmax(0,1fr)_5.5rem_5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_6rem_8.5rem]";

function Alert({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-xs text-danger">
      {message}
    </p>
  );
}

/** Option groups of a product (size, colour…). Every group has one default value. */
export function VariantsField(props: FormProps) {
  // keyName: the default ("id") would hide the database ids of saved rows.
  const { fields, append, remove } = useFieldArray({ control: props.control, name: "variants", keyName: "key" });
  const addButton = useRef<HTMLButtonElement>(null);
  const full = fields.length >= MAX_GROUPS;

  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-md border border-sand p-4">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-ink/70">Options (size, colour…)</legend>
      <p className="text-xs text-ink/55">Shoppers pick one value of each option. The extra price is added to the product price. Leave empty if the product comes one way only. Fill in Stock to count pieces per value (for one option only, e.g. each size); the product&apos;s stock is then their total.</p>
      <Alert message={errorText(props.errors.variants)} />

      {fields.map((group, g) => (
        <OptionGroup
          key={group.key}
          {...props}
          g={g}
          hidden={Boolean(group.id && props.hiddenIds.has(group.id))}
          onRemove={() => {
            remove(g);
            addButton.current?.focus();
          }}
        />
      ))}

      <div>
        {/* aria-disabled instead of disabled: the button takes the focus when an option is removed. */}
        <button
          ref={addButton}
          type="button"
          aria-disabled={full}
          onClick={() => !full && append(newGroup(), { focusName: `variants.${fields.length}.name` })}
          className={buttonClasses("outline", "sm", "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
        >
          <Plus className="h-4 w-4" aria-hidden /> Add option
        </button>
        {full && <p className="mt-1 text-xs text-ink/55">At most {MAX_GROUPS} options per product.</p>}
      </div>
    </fieldset>
  );
}

function OptionGroup({ control, register, setValue, errors, hiddenIds, g, hidden, onRemove }: FormProps & { g: number; hidden: boolean; onRemove: () => void }) {
  const radioName = useId();
  const list = useRef<HTMLUListElement>(null);
  const { fields, append, remove } = useFieldArray({ control, name: `variants.${g}.items`, keyName: "key" });
  const items = useWatch({ control, name: `variants.${g}.items` }) ?? [];
  const title = useWatch({ control, name: `variants.${g}.name` }) || `Option ${g + 1}`;
  const groupErrors = errors.variants?.[g];

  const isHidden = (id?: string) => Boolean(id && hiddenIds.has(id));
  const setDefault = (index: number, count: number) => {
    for (let i = 0; i < count; i++) setValue(`variants.${g}.items.${i}.isDefault`, i === index, { shouldDirty: true });
  };

  const removeItem = (index: number) => {
    const rest = items.filter((_, i) => i !== index);
    remove(index);
    const firstVisible = rest.findIndex((i) => !isHidden(i.id));
    if (firstVisible >= 0 && !rest.some((i) => i.isDefault)) setDefault(firstVisible, rest.length);
    requestAnimationFrame(() => list.current?.querySelectorAll("li")[Math.min(index, rest.length - 1)]?.querySelector("input")?.focus());
  };

  return (
    <div role="group" aria-label={title} className="flex flex-col gap-3 rounded-md border border-sand bg-white p-3">
      <div className="flex items-start gap-2">
        <Input className="min-w-0 flex-1" label="Option name" placeholder="e.g. Size" required {...register(`variants.${g}.name`)} error={errorText(groupErrors?.name) ?? errorText(groupErrors?.id)} />
        <IconButton label={`Remove option ${title}`} danger onClick={onRemove} className="mt-6">
          <Trash2 className="h-4 w-4" aria-hidden />
        </IconButton>
      </div>
      {hidden && (
        <div>
          <Badge>Hidden from shoppers</Badge>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div aria-hidden className={`${itemGrid} text-xs font-semibold uppercase tracking-wider text-ink/70`}>
          <span>Value</span>
          <span>Extra price</span>
          <span>Stock</span>
        </div>
        <ul ref={list} className="flex flex-col gap-3 sm:gap-2">
          {fields.map((field, i) => {
            const item = items[i];
            const itemErrors = groupErrors?.items?.[i];
            const name = item?.name || `value ${i + 1}`;
            return (
              <li key={field.key} className={`${itemGrid} items-start`}>
                <Input aria-label={`Value ${i + 1} of ${title}`} placeholder="e.g. 2.4" required {...register(`variants.${g}.items.${i}.name`)} error={errorText(itemErrors?.name) ?? errorText(itemErrors?.id)} />
                <Input aria-label={`Extra price of ${name}`} type="number" step="0.01" min="0" {...register(`variants.${g}.items.${i}.price`)} error={errorText(itemErrors?.price)} />
                <Input aria-label={`Stock of ${name}`} type="number" step="1" min="0" placeholder="-" {...register(`variants.${g}.items.${i}.stock`)} error={errorText(itemErrors?.stock)} />
                <div className="col-span-3 flex h-8 items-center justify-between gap-2 sm:col-span-1 sm:h-10">
                  {isHidden(item?.id) ? (
                    <Badge>Hidden</Badge>
                  ) : (
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                      <input
                        type="radio"
                        name={radioName}
                        aria-label={`Default: ${name}`}
                        checked={Boolean(item?.isDefault)}
                        onChange={() => setDefault(i, items.length)}
                        className="h-4 w-4 accent-gold"
                      />
                      Default
                    </label>
                  )}
                  <IconButton label={`Remove ${name}`} danger disabled={fields.length === 1} onClick={() => removeItem(i)}>
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ul>
        <Alert message={errorText(groupErrors?.items)} />
        <div>
          <Button
            variant="ghost"
            size="sm"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={fields.length >= MAX_ITEMS}
            onClick={() => append(newItem(!items.some((i) => i.isDefault)), { focusName: `variants.${g}.items.${fields.length}.name` })}
          >
            Add value
          </Button>
        </div>
      </div>
    </div>
  );
}
