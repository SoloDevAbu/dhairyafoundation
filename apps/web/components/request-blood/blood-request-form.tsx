"use client"

import * as React from "react"
import {
  IconCircleCheckFilled,
  IconInfoCircle,
  IconPhone,
} from "@tabler/icons-react"

import {
  BLOOD_GROUPS,
  publicBloodRequestSchema,
  type BloodGroup,
  type BloodRequestUrgency,
  type PublicBloodRequestInput,
} from "@workspace/shared"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@workspace/ui/components/input-group"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@workspace/ui/components/item"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { Spinner } from "@workspace/ui/components/spinner"
import { Textarea } from "@workspace/ui/components/textarea"
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components/toggle-group"

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import {
  getBrowserAccessToken,
  issuesToFieldErrors,
  publicFormError,
  serverFieldErrors,
} from "@/lib/api/public-form"
import { formatBloodGroup, URGENCY_LABELS } from "@/lib/blood-meta"
import { SITE } from "@/lib/site-content"

type FieldName = keyof PublicBloodRequestInput | "consent" | "_root"
type Errors = Partial<Record<FieldName, string>>

type Outcome = {
  request: PublicBloodRequestInput
  response: PublicBloodRequestResponse
}

interface PublicBloodRequestResponse {
  blood_request_id: string
  status: string
  urgency: string
  emergency_broadcast?: {
    broadcasted: boolean
    reason?: string
    notified_users_count?: number
  }
}

/** Urgency choices, most urgent first. */
const URGENCY_CHOICES: {
  value: BloodRequestUrgency
  description: string
}[] = [
  { value: "critical", description: "Needed now: ICU, trauma or surgery" },
  { value: "urgent", description: "Needed within the next 24 hours" },
  { value: "normal", description: "Planned: more than a day away" },
]

/** Taller controls for a phone-first emergency form. */
const CONTROL = "h-11 md:text-base"

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function BloodRequestForm() {
  const [errors, setErrors] = React.useState<Errors>({})
  const [pending, setPending] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)
  const [bloodGroup, setBloodGroup] = React.useState<BloodGroup | "">("")
  const [urgency, setUrgency] = React.useState<BloodRequestUrgency | "">("")
  const [outcome, setOutcome] = React.useState<Outcome | null>(null)
  const resultRef = React.useRef<HTMLDivElement>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const result = publicBloodRequestSchema.safeParse({
      requester_name: data.get("requester_name"),
      requester_phone: data.get("requester_phone"),
      patient_name: data.get("patient_name"),
      blood_group: bloodGroup || undefined,
      units_required: Number(data.get("units_required")),
      urgency: urgency || undefined,
      hospital_name: data.get("hospital_name"),
      hospital_address: data.get("hospital_address"),
    })

    const next: Errors = result.success
      ? {}
      : issuesToFieldErrors<FieldName>(result.error.issues)
    if (!urgency) next.urgency = "Please choose the urgency level."
    if (data.get("consent") !== "on") {
      next.consent = "Please confirm this is a genuine requirement."
    }
    if (Object.keys(next).length === 0 && !token) {
      next._root = "Please wait a moment for the security check to finish."
    }

    setErrors(next)
    if (!result.success || Object.keys(next).length > 0) {
      const first = Object.keys(next)[0]
      if (first && first !== "_root") {
        form
          .querySelector<HTMLElement>(
            `[name="${first}"], #${first}, [data-field="${first}"] button`
          )
          ?.focus()
      }
      return
    }

    setPending(true)
    const response = await callEdgeFunction<PublicBloodRequestResponse>(
      "public-blood-request",
      {
        body: result.data,
        turnstileToken: token ?? undefined,
        accessToken: await getBrowserAccessToken(),
      }
    )
    setPending(false)
    // Turnstile tokens are single use: get a fresh one for any retry.
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (!response.ok) {
      setErrors({
        ...serverFieldErrors<FieldName>(response),
        _root: publicFormError(response),
      })
      return
    }

    setOutcome({ request: result.data, response: response.data })
    setBloodGroup("")
    setUrgency("")
    requestAnimationFrame(() => resultRef.current?.focus())
  }

  /** Props that tie a control to its error message. */
  const invalid = (name: FieldName) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  const error = (name: FieldName) => (
    <FieldError id={`${name}-error`}>{errors[name]}</FieldError>
  )

  if (outcome) {
    return (
      <Card>
        <CardContent>
          <div ref={resultRef} tabIndex={-1} className="outline-none">
            <RequestReceived
              outcome={outcome}
              onNew={() => {
                setOutcome(null)
                setErrors({})
              }}
            />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id="request-form-title" className="text-xl font-bold">
            Patient &amp; hospital details
          </h2>
        </CardTitle>
        <CardDescription>
          Fields marked <span className="text-primary">*</span> are required. It
          takes about a minute.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby="request-form-title"
          aria-busy={pending}
        >
          <FieldGroup>
            <FieldSet>
              <FieldLegend>Patient</FieldLegend>
              <FieldGroup>
                <Field data-invalid={!!errors.patient_name}>
                  <FieldLabel htmlFor="patient_name">
                    Patient name
                    <Required />
                  </FieldLabel>
                  <Input
                    id="patient_name"
                    name="patient_name"
                    placeholder="e.g. Suresh Verma"
                    className={CONTROL}
                    {...invalid("patient_name")}
                  />
                  {error("patient_name")}
                </Field>

                <Field
                  data-invalid={!!errors.blood_group}
                  data-field="blood_group"
                >
                  <FieldLabel id="blood_group-label">
                    Blood group needed
                    <Required />
                  </FieldLabel>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    spacing={2}
                    value={bloodGroup}
                    onValueChange={(value) =>
                      setBloodGroup(value as BloodGroup | "")
                    }
                    aria-labelledby="blood_group-label"
                    className="grid w-full grid-cols-4 sm:grid-cols-8"
                    {...invalid("blood_group")}
                  >
                    {BLOOD_GROUPS.map((group) => (
                      <ToggleGroupItem
                        key={group}
                        value={group}
                        aria-label={`Blood group ${formatBloodGroup(group)}`}
                        className="h-11 w-full font-semibold data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      >
                        {formatBloodGroup(group)}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  {error("blood_group")}
                </Field>

                <Field
                  data-invalid={!!errors.units_required}
                  className="sm:max-w-48"
                >
                  <FieldLabel htmlFor="units_required">
                    Units needed
                    <Required />
                  </FieldLabel>
                  <Input
                    id="units_required"
                    name="units_required"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={20}
                    defaultValue={1}
                    className={CONTROL}
                    {...invalid("units_required")}
                  />
                  <FieldDescription>1 to 20 units.</FieldDescription>
                  {error("units_required")}
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSeparator />

            <FieldSet>
              <FieldLegend>Hospital</FieldLegend>
              <FieldGroup>
                <Field data-invalid={!!errors.hospital_name}>
                  <FieldLabel htmlFor="hospital_name">
                    Hospital name
                    <Required />
                  </FieldLabel>
                  <Input
                    id="hospital_name"
                    name="hospital_name"
                    placeholder="e.g. Government Medical College & Hospital"
                    className={CONTROL}
                    {...invalid("hospital_name")}
                  />
                  {error("hospital_name")}
                </Field>

                <Field data-invalid={!!errors.hospital_address}>
                  <FieldLabel htmlFor="hospital_address">
                    Hospital address
                    <Required />
                  </FieldLabel>
                  <Textarea
                    id="hospital_address"
                    name="hospital_address"
                    rows={2}
                    placeholder="e.g. Ward 4, Civil Lines, Yavatmal"
                    className="md:text-base"
                    {...invalid("hospital_address")}
                  />
                  <FieldDescription>
                    Area and city help us find donors nearby.
                  </FieldDescription>
                  {error("hospital_address")}
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSeparator />

            <FieldSet>
              <FieldLegend>Contact person</FieldLegend>
              <FieldDescription>
                Our team and donors will call this number.
              </FieldDescription>
              <FieldGroup className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={!!errors.requester_name}>
                  <FieldLabel htmlFor="requester_name">
                    Name
                    <Required />
                  </FieldLabel>
                  <Input
                    id="requester_name"
                    name="requester_name"
                    autoComplete="name"
                    placeholder="e.g. Ananya Verma"
                    className={CONTROL}
                    {...invalid("requester_name")}
                  />
                  {error("requester_name")}
                </Field>

                <Field data-invalid={!!errors.requester_phone}>
                  <FieldLabel htmlFor="requester_phone">
                    Mobile number
                    <Required />
                  </FieldLabel>
                  <InputGroup className="h-11">
                    <InputGroupAddon>
                      <InputGroupText className="font-mono">+91</InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      id="requester_phone"
                      name="requester_phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder="99001 44556"
                      className="font-mono md:text-base"
                      {...invalid("requester_phone")}
                    />
                  </InputGroup>
                  {error("requester_phone")}
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSeparator />

            <FieldSet data-field="urgency">
              <FieldLegend>
                How urgent is it?
                <Required />
              </FieldLegend>
              <FieldDescription>
                Critical and within-24-hour requests alert matching donors
                immediately.
              </FieldDescription>
              <RadioGroup
                value={urgency}
                onValueChange={(value) =>
                  setUrgency(value as BloodRequestUrgency)
                }
                className="grid gap-3 sm:grid-cols-3"
                {...invalid("urgency")}
              >
                {URGENCY_CHOICES.map((choice) => (
                  <FieldLabel
                    key={choice.value}
                    htmlFor={`urgency-${choice.value}`}
                  >
                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldTitle>{URGENCY_LABELS[choice.value]}</FieldTitle>
                        <FieldDescription>
                          {choice.description}
                        </FieldDescription>
                      </FieldContent>
                      <RadioGroupItem
                        id={`urgency-${choice.value}`}
                        value={choice.value}
                      />
                    </Field>
                  </FieldLabel>
                ))}
              </RadioGroup>
              {error("urgency")}
            </FieldSet>

            <FieldSeparator />

            <Alert>
              <IconInfoCircle aria-hidden />
              <AlertDescription>
                We contact registered donors near the hospital. Donor details
                are shared only with their consent.
              </AlertDescription>
            </Alert>

            <Field orientation="horizontal" data-invalid={!!errors.consent}>
              <Checkbox id="consent" name="consent" {...invalid("consent")} />
              <FieldContent>
                <FieldLabel htmlFor="consent" className="font-normal">
                  I confirm this is a genuine medical blood requirement and
                  agree that Dhairya Foundation may coordinate with hospitals
                  and donors on my behalf.
                </FieldLabel>
                {error("consent")}
              </FieldContent>
            </Field>

            <TurnstileWidget
              key={widgetKey}
              onToken={setToken}
              onExpire={() => setToken(null)}
              onError={() => setToken(null)}
              className="min-h-[65px]"
            />

            {errors._root ? (
              <Alert variant="destructive" role="alert">
                <IconInfoCircle aria-hidden />
                <AlertTitle>{errors._root}</AlertTitle>
                <AlertDescription>
                  For an emergency, call our 24/7 desk now:{" "}
                  <a href={SITE.helplineHref} className="font-semibold">
                    {SITE.helpline}
                  </a>
                </AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              size="lg"
              className="h-12 w-full text-base"
              disabled={pending}
            >
              {pending ? <Spinner data-icon="inline-start" /> : null}
              {pending ? "Sending request…" : "Submit Emergency Blood Request"}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function RequestReceived({
  outcome,
  onNew,
}: {
  outcome: Outcome
  onNew: () => void
}) {
  const { request, response } = outcome
  const broadcast = response.emergency_broadcast
  const notified = broadcast?.notified_users_count ?? 0
  const reference = response.blood_request_id.slice(0, 8).toUpperCase()

  const details = [
    ["Patient", request.patient_name],
    [
      "Blood needed",
      `${request.units_required} unit(s) of ${formatBloodGroup(request.blood_group)}`,
    ],
    ["Hospital", request.hospital_name],
    ["Urgency", URGENCY_LABELS[request.urgency]],
  ] as const

  return (
    <div className="grid gap-5" role="status">
      <div className="flex items-start gap-3">
        <IconCircleCheckFilled
          className="mt-0.5 size-7 shrink-0 text-success"
          aria-hidden
        />
        <div>
          <h2 className="text-xl font-semibold">Request received</h2>
          <p className="mt-1 text-muted-foreground">
            Reference <span className="font-mono font-medium">{reference}</span>
            . Our coordination team will call {request.requester_name} on{" "}
            {request.requester_phone}.
          </p>
        </div>
      </div>

      <ItemGroup className="grid gap-2 sm:grid-cols-2">
        {details.map(([label, value]) => (
          <Item key={label} variant="muted" size="sm">
            <ItemContent>
              <ItemDescription>{label}</ItemDescription>
              <ItemTitle>{value}</ItemTitle>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>

      {broadcast?.broadcasted && notified > 0 ? (
        <Alert className="border-success/30 bg-success/10">
          <IconCircleCheckFilled className="text-success" aria-hidden />
          <AlertTitle>
            {notified} registered {notified === 1 ? "donor was" : "donors were"}{" "}
            alerted
          </AlertTitle>
          <AlertDescription>
            Matching donors got an emergency notification and SMS. Donors who
            can help will be connected through our team.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert>
          <IconInfoCircle aria-hidden />
          <AlertDescription>
            Our team will review the request and contact matching donors.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <a href={SITE.helplineHref}>
            <IconPhone data-icon="inline-start" aria-hidden />
            Call {SITE.helpline}
          </a>
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={onNew}>
          Submit another request
        </Button>
      </div>
    </div>
  )
}
