'use client'

// Bodega Central: el stock y lo que nace de él (ingresos, bajas, armar una
// reposición, Excel, exportaciones).
//
// Tenía tres pestañas: *Envíos* y *Devoluciones* eran listados de traslados y
// se fueron a **Envíos y pedidos**, que los muestra junto con los pedidos
// entre sucursales y con las mismas acciones. Acá quedó solo el stock, así que
// ya no hace falta la barra de pestañas.

import CentralWarehouseTable from './CentralWarehouseTable'

const CentralWarehouseView = () => <CentralWarehouseTable />

export default CentralWarehouseView
