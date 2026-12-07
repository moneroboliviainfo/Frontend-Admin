'use client'

import { useState } from 'react'

import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'

import BranchRequestSettings from '@/views/Dashboard/settings/BranchRequestSettings'
import SaleEditSettings from '@/views/Dashboard/settings/SaleEditSettings'
import GiftCardSettings from '@/views/Dashboard/settings/GiftCardSettings'

const SettingsPage = () => {
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <Typography variant='h4' sx={{ paddingLeft: '20px' }}>
          Configuraciones
        </Typography>
      </Grid>
      <Grid size={{ xs: 12 }}>
        <BranchRequestSettings />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <SaleEditSettings showMessage={(message, severity) => setSnackbar({ message, severity })} />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <GiftCardSettings showMessage={(message, severity) => setSnackbar({ message, severity })} />
      </Grid>

      <Snackbar
        open={!!snackbar}
        autoHideDuration={4000}
        onClose={() => setSnackbar(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar?.severity} onClose={() => setSnackbar(null)} variant='filled'>
          {snackbar?.message}
        </Alert>
      </Snackbar>
    </Grid>
  )
}

export default SettingsPage
