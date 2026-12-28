import {
  type Edit,
  printPart,
  type Result,
  rowStep,
  type Run,
  shownText,
  slotRuns,
  type Step,
  type TextStep,
} from '@rolltables/core'
import {DicesIcon} from 'lucide-react'
import {createContext, Fragment, type ReactNode, useContext} from 'react'
import {Button} from './components/ui/button.tsx'

type OnEdit = (edit: Edit) => void

const EditContext = createContext<OnEdit>(() => {})

/** Everything a roll came to, each part of which can be rolled again. */
export const ResultView = ({
  result,
  onEdit,
}: {
  result: Result
  onEdit: OnEdit
}) => (
  <EditContext value={onEdit}>
    <ul>
      <RunView run={result.root} />
    </ul>
  </EditContext>
)

const Reroll = ({at, name}: {at: string; name: string}) => {
  const onEdit = useContext(EditContext)
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={`Reroll ${name}`}
      title={`Reroll ${name}`}
      className="text-muted-foreground"
      onClick={() => onEdit({do: 'reroll', at})}
    >
      <DicesIcon />
    </Button>
  )
}

const Line = ({children}: {children: ReactNode}) => (
  <div className="flex items-start gap-1.5 py-0.5">{children}</div>
)

const ErrorLine = ({children}: {children: ReactNode}) => (
  <p className="py-0.5 text-destructive">{children}</p>
)

const RunView = ({run}: {run: Run}) => {
  const head = rowStep(run)
  const title = run.target.title ?? run.target.path
  const text = head && shownText(head)
  const inside = <InsideRun run={run} />
  // An inline rollable may have neither; what it rolled then takes its place.
  if (!title && !text) return inside
  return (
    <li>
      <Line>
        <p className="min-w-0 whitespace-pre-line">
          {title && (
            <span className="text-muted-foreground">
              {title}
              {text && ': '}
            </span>
          )}
          {head && <Text step={head} />}
        </p>
        <Reroll at={run.address} name={title ?? text ?? 'this'} />
      </Line>
      <ul className="ml-1.5 border-l pl-4 empty:hidden">{inside}</ul>
    </li>
  )
}

/** All that a run holds besides the text that heads it, or fills a slot. */
const InsideRun = ({run}: {run: Run}) => {
  const head = rowStep(run)
  return (
    <>
      {run.error && (
        <li>
          <ErrorLine>{run.error}</ErrorLine>
        </li>
      )}
      {[...run.fallbacks, ...run.steps].map((step) =>
        step === head ? (
          <Fragment key={step.address}>
            {head.error && (
              <li>
                <ErrorLine>{head.error}</ErrorLine>
              </li>
            )}
            <BeneathSlots step={head} />
          </Fragment>
        ) : (
          <StepView key={step.address} step={step} />
        ),
      )}
    </>
  )
}

const BeneathSlots = ({step}: {step: TextStep}) =>
  slotRuns(step).map((run) => <InsideRun key={run.address} run={run} />)

const StepView = ({step}: {step: Step}) => {
  const onEdit = useContext(EditContext)
  const error = step.error && <ErrorLine>{step.error}</ErrorLine>
  if (step.kind === 'store') return error ? <li>{error}</li> : null
  if (step.kind === 'text') {
    const isRolled =
      step.typed === undefined &&
      step.parts.some(({kind}) => ['dice', 'percent', 'slot'].includes(kind))
    return (
      <li>
        <Line>
          <p className="min-w-0 whitespace-pre-line">
            <Text step={step} />
          </p>
          {isRolled && <Reroll at={step.address} name={`“${step.plain}”`} />}
        </Line>
        {error}
        <ul className="ml-1.5 border-l pl-4 empty:hidden">
          <BeneathSlots step={step} />
        </ul>
      </li>
    )
  }
  if (step.unopened) {
    const title = step.target.title ?? step.target.path ?? 'a roll'
    return (
      <li className="py-0.5">
        <Button
          variant="outline"
          size="xs"
          onClick={() => onEdit({do: 'open', at: step.address})}
        >
          Open {title}
        </Button>
      </li>
    )
  }
  return (
    <>
      {error && <li>{error}</li>}
      {step.runs.map((run) => (
        <RunView key={run.address} run={run} />
      ))}
    </>
  )
}

/**
 * The text of a run that had just one row to land on and rolled nothing in it
 * but slots. Rerolling the run could only reroll those, so each is offered
 * instead.
 */
const onlyRow = (run: Run): TextStep | undefined => {
  const head = rowStep(run)
  const hasOneRow = run.dice?.groups.every(({sides}) => sides === 1)
  const kinds = head?.parts.map(({kind}) => kind) ?? []
  return hasOneRow &&
    head?.typed === undefined &&
    kinds.includes('slot') &&
    !kinds.includes('dice') &&
    !kinds.includes('percent')
    ? head
    : undefined
}

/** A text, showing which percentage came up, and rerolling slots by a click. */
const Text = ({step}: {step: TextStep}) => {
  const onEdit = useContext(EditContext)
  if (step.typed !== undefined) return step.typed
  return step.parts.map((part, index) => {
    if (part.kind === 'slot') {
      // One that rolled several times may show any of them.
      if (part.runs.length !== 1) return part.text
      const inner = onlyRow(part.runs[0])
      // Not when the slot changed its letter case, which the parts don't have.
      if (inner && inner.plain === part.text)
        return <Text key={index} step={inner} />
      const at = part.runs[0].address
      return (
        <button
          key={index}
          type="button"
          title={`Reroll ${part.name}`}
          className="cursor-pointer rounded-sm underline decoration-muted-foreground decoration-dotted underline-offset-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => onEdit({do: 'reroll', at})}
        >
          {part.text}
        </button>
      )
    }
    if (part.kind === 'percent') {
      const text = `${part.text} (${part.chance}%)`
      return part.chosen ? (
        <strong key={index}>{text}</strong>
      ) : (
        <span key={index} className="text-muted-foreground">
          {text}
        </span>
      )
    }
    return printPart(part)
  })
}
