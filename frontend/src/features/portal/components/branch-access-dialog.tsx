import { useState } from 'react'
import { toast } from 'sonner'
import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { actionErrorMessage } from '@/lib/errors'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getStaffService } from '../api/staff-service'
import type { Branch, StaffMember } from '../api/types'
import { usePortal } from '../context'

function BranchAccessForm({ member, branches, onDone }: { member: StaffMember; branches: readonly Branch[]; onDone: () => void }) {
  const { storeId, invalidateStore } = usePortal()
  const initial = member.branchIds ?? []
  const [selected, setSelected] = useState<string[]>(initial)
  const [error, setError] = useState<string>()
  const submit = useSubmitOnce(async (ids: string[]) => (await getStaffService()).assignBranches(storeId, member.id, ids))
  const fullName = `${member.name} ${member.surname}`.trim()
  const unchanged = selected.length === initial.length && selected.every((id) => initial.includes(id))
  const hidden = initial.filter((id) => !branches.some((branch) => branch.id === id))

  function toggle(id: string, checked: boolean) {
    setSelected((current) => (checked ? [...current, id] : current.filter((value) => value !== id)))
  }

  async function save() {
    setError(undefined)
    const result = await submit.run(selected)
    if (result.status === 'ok') {
      invalidateStore()
      toast.success(selected.length === 0 ? `${fullName} ya no tiene sucursales asignadas.` : `Sucursales de ${fullName} actualizadas.`)
      onDone()
    } else if (result.status === 'error') {
      setError(actionErrorMessage(result.error, 'No pudimos guardar las sucursales. Inténtalo de nuevo.'))
    }
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={submit.pending || undefined}>
      <DialogHeader>
        <DialogTitle>Sucursales de {fullName}</DialogTitle>
        <DialogDescription>Verá inventario, pedidos y reportes solo de las sucursales que marques. Sin ninguna, no verá datos de sucursal.</DialogDescription>
      </DialogHeader>
      {error ? <FormAlert title="No se guardaron las sucursales">{error}</FormAlert> : null}
      <fieldset className="flex flex-col gap-2" disabled={submit.pending}>
        <legend className="sr-only">Sucursales asignadas</legend>
        {branches.length === 0 ? <p className="text-sm text-ap-muted">El almacén aún no tiene sucursales activas.</p> : null}
        {branches.map((branch) => (
          <label key={branch.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-ap-line px-3 text-sm">
            <Checkbox checked={selected.includes(branch.id)} onCheckedChange={(checked) => toggle(branch.id, checked === true)} />
            <span>{branch.name}</span>
          </label>
        ))}
        {hidden.map((id) => (
          <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-ap-line px-3 text-sm text-ap-muted">
            <Checkbox checked={selected.includes(id)} onCheckedChange={(checked) => toggle(id, checked === true)} />
            <span>Sucursal inactiva</span>
          </label>
        ))}
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" className="h-11 px-4" disabled={submit.pending} onClick={onDone}>
          Cancelar
        </Button>
        <Button type="button" className="h-11 px-4" disabled={submit.pending || unchanged} onClick={() => void save()}>
          {submit.pending ? 'Guardando…' : 'Guardar sucursales'}
        </Button>
      </DialogFooter>
    </div>
  )
}

/** Asigna las sucursales de un colaborador que no es propietario ni administrador (`PUT /staff/members/{id}/branches`). */
export function BranchAccessDialog({ member, branches, onClose }: { member: StaffMember | undefined; branches: readonly Branch[]; onClose: () => void }) {
  // Conserva el último colaborador mientras dura la animación de cierre, para no mostrar el diálogo vacío.
  const [shown, setShown] = useState(member)
  if (member !== undefined && member !== shown) setShown(member)
  return (
    <Dialog open={member !== undefined} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {shown ? <BranchAccessForm key={`${shown.id}:${(shown.branchIds ?? []).join(',')}:${member === undefined ? 'closed' : 'open'}`} member={shown} branches={branches} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  )
}
