import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'

import GiftCardTypesTable from '@/views/Dashboard/gift-card-types/GiftCardTypesTable'

const GiftCardTypesPage = () => {
  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <Typography variant='h4' sx={{ paddingLeft: '20px' }}>
          Tipos de gift card
        </Typography>
      </Grid>
      <Grid size={{ xs: 12 }}>
        <GiftCardTypesTable />
      </Grid>
    </Grid>
  )
}

export default GiftCardTypesPage
