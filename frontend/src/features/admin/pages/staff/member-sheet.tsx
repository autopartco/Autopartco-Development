import { useState } from 'react'
import { toast } from 'sonner'
import { TextField } from '@/components/common/form-fields'
import { SelectField } from '@/components/common/form-controls'
import { getAdminConsoleService } from '../../api/admin-console-service'
import type { NewStaffMember, StaffRole } from '../../api/console-types'
import { FormSheet } from '../../components/admin-kit'
import { EMPTY_MEMBER, reload } from './helpers'

/** Alta de miembro: datos personales, correo y rol. La persona recibe un correo para definir su contraseña. */
export function MemberSheet({ open, onOpenChange, roles }: { open: boolean; onOpenChange: (open: boolean) => void; roles: StaffRole[] }) {
  const [values, setValues] = useState<NewStaffMember>(EMPTY_MEMBER)
  const [errors, setErrors] = useState<Partial<Record<keyof NewStaffMember, string>>>({})
  const set = (name: keyof NewStaffMember, value: string) => setValues((current) => ({ ...current, [name]: value }))

  function validate(): boolean {
    const next: Partial<Record<keyof NewStaffMember, string>> = {}
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email.trim())) next.email = 'Escribe un correo válido.'
    if (!values.name.trim()) next.name = 'Escribe el nombre.'
    if (!values.surname.trim()) next.surname = 'Escribe el apellido.'
    if (!/^[0-9A-Za-z-]{5,20}$/.test(values.identification.trim())) next.identification = 'Entre 5 y 20 caracteres, sin espacios.'
    if (!values.dateBirth || values.dateBirth >= new Date().toISOString().slice(0, 10)) next.dateBirth = 'Elige una fecha anterior a hoy.'
    if (!/^\+?[0-9 ().-]{7,20}$/.test(values.numberPhone.trim())) next.numberPhone = 'Escribe un teléfono válido.'
    if (!values.roleId) next.roleId = 'Elige un rol.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setValues(EMPTY_MEMBER)
          setErrors({})
        }
        onOpenChange(next)
      }}
      title="Agregar al equipo"
      description="Crea una cuenta de administración o soporte. La persona recibe un correo para definir su contraseña."
      submitLabel="Agregar"
      what="el miembro"
      onSubmit={async () => {
        if (!validate()) return false
        const member = await getAdminConsoleService().addStaffMember({ ...values, email: values.email.trim(), name: values.name.trim(), surname: values.surname.trim() })
        toast.success(`Agregaste a ${member.name ?? member.email}. Le enviamos el correo para definir su contraseña.`)
        setValues(EMPTY_MEMBER)
        reload()
      }}
    >
      <TextField id="miembro-correo" label="Correo" type="email" autoComplete="off" value={values.email} error={errors.email} onChange={(event) => set('email', event.target.value)} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="miembro-nombre" label="Nombre" autoComplete="off" value={values.name} error={errors.name} onChange={(event) => set('name', event.target.value)} required />
        <TextField id="miembro-apellido" label="Apellido" autoComplete="off" value={values.surname} error={errors.surname} onChange={(event) => set('surname', event.target.value)} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="miembro-identificacion" label="Identificación" autoComplete="off" value={values.identification} error={errors.identification} onChange={(event) => set('identification', event.target.value)} required />
        <TextField id="miembro-nacimiento" label="Fecha de nacimiento" type="date" value={values.dateBirth} error={errors.dateBirth} onChange={(event) => set('dateBirth', event.target.value)} required />
      </div>
      <TextField id="miembro-telefono" label="Teléfono" type="tel" autoComplete="off" value={values.numberPhone} error={errors.numberPhone} onChange={(event) => set('numberPhone', event.target.value)} required />
      <SelectField
        id="miembro-rol"
        label="Rol"
        placeholder="Elige un rol"
        options={roles.map((role) => ({ value: role.id, label: role.name }))}
        value={values.roleId}
        error={errors.roleId}
        hint={roles.find((role) => role.id === values.roleId)?.description ?? undefined}
        onChange={(event) => set('roleId', event.target.value)}
      />
    </FormSheet>
  )
}
