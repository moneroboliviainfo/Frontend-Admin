'use client'

import { useState } from 'react'

import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Tab from '@mui/material/Tab'
import TabContext from '@mui/lab/TabContext'
import TabList from '@mui/lab/TabList'
import TabPanel from '@mui/lab/TabPanel'

import { usePendingCount } from '@/hooks/useBranchTransfers'
import { useUserRole } from '@/hooks/useUserRole'
import MyReplenishment from './MyReplenishment'
import PendingReplenishmentsTable from './PendingReplenishmentsTable'

// Una reposicion es un pedido de la tienda a la central: la tienda pide, la central
// atiende o rechaza. Recibir lo que llego no vive aca sino en Inventario, que es el
// unico lugar donde entra mercaderia de la central
const ReplenishmentsView = () => {
  const { isAdminLike } = useUserRole()
  const [tab, setTab] = useState('current')

  // Central (sin branchId): cuantas tiendas esperan. Tienda: 1 si tiene la suya abierta
  const { data: pending } = usePendingCount()
  const replenishmentRequestsPending = pending?.replenishmentRequestsPending || 0

  return (
    <TabContext value={tab}>
      <TabList onChange={(_, value) => setTab(value)} sx={{ mb: 4 }}>
        <Tab
          value='current'
          label={
            <Box className='flex items-center gap-2'>
              <span>{isAdminLike ? 'Avisos por atender' : 'Mi aviso'}</span>
              {replenishmentRequestsPending > 0 && (
                <Chip
                  label={isAdminLike ? replenishmentRequestsPending : 'Pendiente'}
                  size='small'
                  variant='tonal'
                  color='warning'
                />
              )}
            </Box>
          }
        />
      </TabList>

      <TabPanel value='current' sx={{ p: 0 }}>
        {isAdminLike ? <PendingReplenishmentsTable /> : <MyReplenishment />}
      </TabPanel>
    </TabContext>
  )
}

export default ReplenishmentsView
