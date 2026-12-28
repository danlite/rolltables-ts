import type {
  Edit,
  InputInfo,
  Library,
  Outcome,
  Unavailable,
  Values,
} from '@rolltables/core'
import {DicesIcon} from 'lucide-react'
import {useState} from 'react'
import {Button} from './components/ui/button.tsx'
import {InputField} from './input-field.tsx'
import {PathLinks} from './path-links.tsx'
import type {Readme} from './readmes.ts'
import {ResultView} from './result-view.tsx'
import {hrefOf} from './tree.ts'

type Props = {
  library: Library
  path: string
  /** The README of the folder of the same name, if there is one. */
  folder?: Readme
}

const canRoll = (library: Library, path: string): boolean =>
  library.list().some((one) => one.path === path)

export const TablePage = ({library, path, folder}: Props) => {
  const [inputs, setInputs] = useState<Record<string, number | undefined>>({})
  const [rolled, setRolled] = useState<{
    library: Library
    outcome: Outcome | Unavailable
  }>()

  if (!canRoll(library, path)) return <p>There is nothing to roll at {path}.</p>

  const show = (outcome: Outcome | Unavailable) => setRolled({library, outcome})
  const {title, instructions, inputs: known} = library.describe(path)

  const roll = () => {
    const given: Values = {}
    for (const {name} of known) {
      const value = inputs[name]
      if (value !== undefined) given[name] = value
    }
    return library.run(path, given)
  }
  if (!rolled) show(roll())
  // The tables were edited, so the same roll may read differently now.
  else if (rolled.library !== library)
    show(
      'saved' in rolled.outcome ? library.replay(rolled.outcome.saved) : roll(),
    )

  const outcome =
    rolled && 'saved' in rolled.outcome ? rolled.outcome : undefined
  const edit = (change: Edit) => {
    if (outcome) show(library.edit(outcome.saved, change))
  }

  return (
    <article className="max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">
          {title ?? path.split('/').at(-1)}
        </h1>
        <PathLinks path={path} />
        {folder && (
          <p className="text-sm">
            <a
              href={hrefOf(`${path}/`)}
              className="underline underline-offset-4 hover:text-muted-foreground"
            >
              About {folder.title || 'this folder'}
            </a>
          </p>
        )}
        {instructions && (
          <p className="pt-2 whitespace-pre-line">{instructions}</p>
        )}
      </header>
      <form
        className="flex flex-wrap items-end gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          show(roll())
        }}
      >
        {known.map((input) => (
          <InputField
            key={input.name}
            input={input}
            value={inputs[input.name]}
            onChange={(value) => setInputs({...inputs, [input.name]: value})}
          />
        ))}
        <Button type="submit">
          <DicesIcon /> Roll again
        </Button>
      </form>
      {outcome && (
        <section aria-label="Result" className="space-y-3">
          <InputsUsed known={known} values={outcome.result.root.inputs} />
          <ResultView result={outcome.result} onEdit={edit} />
        </section>
      )}
    </article>
  )
}

/** What the roll went by, which tells what an input left alone came to. */
const InputsUsed = ({known, values}: {known: InputInfo[]; values: Values}) => {
  const used = known.flatMap(({name, scale}) =>
    name in values
      ? [`${name}: ${scale?.[values[name] - 1] ?? values[name]}`]
      : [],
  )
  return used.length ? (
    <p className="text-sm text-muted-foreground">
      Rolled with {used.join(', ')}
    </p>
  ) : null
}
