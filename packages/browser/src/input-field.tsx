import type {InputInfo} from '@rolltables/core'
import {useId} from 'react'
import {Input} from './components/ui/input.tsx'
import {Label} from './components/ui/label.tsx'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/ui/select.tsx'

type Props = {
  input: InputInfo
  value: number | undefined
  onChange: (value: number | undefined) => void
}

/** Sets one input, or leaves it for the table to fill. */
export const InputField = ({input, value, onChange}: Props) => {
  const id = useId()
  const {name, scale, fallback} = input
  const unset = fallback === undefined ? 'Not set' : 'Just roll it'
  const items = [
    {label: unset, value: null},
    ...(scale ?? []).map((label, index) => ({label, value: index + 1})),
  ]
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{name}</Label>
      {scale ? (
        <Select
          items={items}
          value={value ?? null}
          onValueChange={(chosen) => onChange(chosen ?? undefined)}
        >
          <SelectTrigger id={id} className="min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map(({label, value}) => (
              <SelectItem key={label} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          type="number"
          step={1}
          className="w-40"
          placeholder={unset}
          value={value ?? ''}
          onChange={({target}) =>
            onChange(target.value === '' ? undefined : target.valueAsNumber)
          }
        />
      )}
    </div>
  )
}
