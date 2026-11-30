import AdventCalendarManager from '@/components/admin/AdventCalendarManager'
import { AdminManagementPage } from '@/components/admin/AdminManagement'

export default function AdventCalendarAdminPage() {
  return (
    <AdminManagementPage
      title="Calendario dell’Avvento"
      context="Comunicazione"
      description="Carica, controlla e pubblica le 24 card delle squadre PVA autorizzate."
    >
      <AdventCalendarManager />
    </AdminManagementPage>
  )
}
