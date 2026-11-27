import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'

import TransfersTable from '@/views/Dashboard/transfers/TransfersTable'

const TransfersPage = () => {
  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <Typography variant='h4' sx={{ paddingLeft: '20px' }}>
          Traslados
        </Typography>
      </Grid>
      <Grid size={{ xs: 12 }}>
        <TransfersTable />
      </Grid>
    </Grid>
  )
}

export default TransfersPage
