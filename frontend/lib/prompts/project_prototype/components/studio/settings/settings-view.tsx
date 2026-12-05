'use client'

import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { PageHeader, SectionCard } from '@/components/studio/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { BUSINESS, ROLE_PERMISSIONS, TEAM_MEMBERS } from '@/lib/studio/catalogue'
import { useStudioStore } from '@/lib/studio/store'
import type { Role } from '@/lib/studio/types'

const ROLES: Role[] = ['Administrator', 'Manager', 'Product editor', 'Inventory manager']

const selectClass =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function SettingsView() {
  const { toast } = useStudioStore()
  const [members, setMembers] = useState(TEAM_MEMBERS)
  const [signOff, setSignOff] = useState(true)
  const [aiStock, setAiStock] = useState(true)
  const [autoAlt, setAutoAlt] = useState(true)

  const changeRole = (email: string, role: Role) =>
    setMembers((current) => current.map((member) => (member.email === email ? { ...member, role } : member)))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="Business profile, team roles and assistant preferences." />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Business profile" description="Shown on your website and receipts">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              toast('Business profile saved')
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-name">Business name</Label>
              <Input id="business-name" defaultValue={BUSINESS.name} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-location">Location</Label>
              <Input id="business-location" defaultValue={BUSINESS.location} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-currency">Currency</Label>
              <select id="business-currency" defaultValue="KES" className={selectClass}>
                <option value="KES">Kenyan shilling (KES)</option>
                <option value="USD">US dollar (USD)</option>
              </select>
            </div>
            <div>
              <Button type="submit">Save profile</Button>
            </div>
          </form>
        </SectionCard>

        <SectionCard title="Assistant preferences" description="Control what the assistant can do without asking">
          <div className="flex flex-col gap-4">
            <PreferenceRow
              id="pref-signoff"
              label="Require sign-off before publishing"
              hint="Products wait in the queue until someone approves them."
              checked={signOff}
              onChange={setSignOff}
            />
            <PreferenceRow
              id="pref-stock"
              label="Allow AI stock proposals"
              hint="The assistant suggests stock changes from orders and delivery notes."
              checked={aiStock}
              onChange={setAiStock}
            />
            <PreferenceRow
              id="pref-alt"
              label="Generate image descriptions"
              hint="Adds alt text to product photos automatically."
              checked={autoAlt}
              onChange={setAutoAlt}
            />
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Team and roles" description="Changes apply to this prototype only.">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => (
                <TableRow key={member.email}>
                  <TableCell className="font-medium">{member.name}</TableCell>
                  <TableCell className="text-muted-foreground">{member.email}</TableCell>
                  <TableCell>
                    <select
                      aria-label={`Role for ${member.name}`}
                      value={member.role}
                      onChange={(event) => changeRole(member.email, event.target.value as Role)}
                      className={selectClass}
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell>{member.status}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      <SectionCard title="Permissions" description="What each role can do in the Studio">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                {ROLES.map((role) => (
                  <TableHead key={role} className="text-center">
                    {role}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROLE_PERMISSIONS.map((row) => (
                <TableRow key={row.action}>
                  <TableCell>{row.action}</TableCell>
                  {ROLES.map((role) => (
                    <TableCell key={role} className="text-center">
                      {row.roles[role] ? (
                        <>
                          <Check aria-hidden="true" className="mx-auto size-4 text-primary" />
                          <span className="sr-only">Allowed</span>
                        </>
                      ) : (
                        <>
                          <X aria-hidden="true" className="mx-auto size-4 text-muted-foreground" />
                          <span className="sr-only">Not allowed</span>
                        </>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
    </div>
  )
}

function PreferenceRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-sm text-muted-foreground text-pretty">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
