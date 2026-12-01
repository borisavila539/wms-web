import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import { Layers, Printer, Search } from 'lucide-react'
import { WmSApi } from '../../../api/WMSapi'
import { Impresoras, ListTelasFilter, ParmsFilter, PickingDefecto, TelasFilterByReference } from './ReceptionTela.types'
import { HeaderGenerico, TablaGenerica, ColumnConfig } from '../../../Components'
import { IcoDownload, IcoX, Spinner } from '../../../Components/icons'
// @ts-ignore
import '../../../Styles/TemplateGenericoScreen.css'
// @ts-ignore
import './ReceptionTela.css'

const FILAS_POR_PAGINA = 30

// Campos de texto del filtro (búsqueda parcial en el SP)
type CampoTexto = 'journalId' | 'inventBatchId' | 'reference' | 'color' | 'inventSerialId' | 'vendRoll' | 'configId' | 'ubicacion'
const CAMPOS: { key: CampoTexto, label: string, placeholder: string }[] = [
    { key: 'journalId', label: 'Diario', placeholder: 'REC-…' },
    { key: 'inventBatchId', label: 'Importación', placeholder: 'IM…' },
    { key: 'reference', label: 'Referencia', placeholder: 'Referencia' },
    { key: 'color', label: 'Color', placeholder: 'Color' },
    { key: 'inventSerialId', label: 'Número de rollo', placeholder: 'RO…' },
    { key: 'vendRoll', label: 'Rollo proveedor', placeholder: 'Rollo proveedor' },
    { key: 'configId', label: 'Configuración', placeholder: 'Configuración' },
    { key: 'ubicacion', label: 'Ubicación', placeholder: 'Ubicación' },
]

type Filtros = Record<CampoTexto, string> & { defecto: string, escaneado: '' | 'si' | 'no' }
const FILTROS_INICIALES: Filtros = {
    journalId: 'REC-', inventBatchId: '', reference: '', color: '', inventSerialId: '', vendRoll: '',
    configId: '', ubicacion: '', defecto: '', escaneado: '',
}

// Mismos parámetros que enviaba la pantalla anterior (vacío = null = sin filtro)
const aParametros = (f: Filtros, pageNumber: number, pageSize: number): ParmsFilter => ({
    journalId: f.journalId,
    color: f.color || null,
    inventBatchId: (f.inventBatchId || null) as any,
    inventSerialId: (f.inventSerialId || null) as any,
    isScanning: f.escaneado === '' ? null : f.escaneado === 'si',
    telaPickingDefectoId: f.defecto ? Number(f.defecto) : null,
    reference: f.reference || null,
    ubicacion: f.ubicacion || null,
    vendRoll: f.vendRoll || null,
    configId: (f.configId || null) as any,
    pageNumber,
    pageSize,
})

// La base guarda 0001-01-01 cuando el rollo no se ha escaneado
const fechaHora = (v: Date | string | null) => {
    if (!v) return null
    const d = new Date(v)
    if (isNaN(d.getTime()) || d.getFullYear() <= 1900) return null
    return d.toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })
}
const numero = (v: number, dec = 0) => (v ?? 0).toLocaleString('es-HN', { minimumFractionDigits: dec, maximumFractionDigits: dec })

const ReceptionTela = () => {
    const [data, setData] = useState<ListTelasFilter[]>([])
    const [filtros, setFiltros] = useState<Filtros>(FILTROS_INICIALES)
    // Paginación, Excel e impresión usan los filtros de la última búsqueda
    const [aplicados, setAplicados] = useState<Filtros>(FILTROS_INICIALES)
    const [paginaActual, setPaginaActual] = useState(1)
    const [totalRegistros, setTotalRegistros] = useState(0)
    const [porReferencia, setPorReferencia] = useState<TelasFilterByReference | null>(null)
    const [defectos, setDefectos] = useState<PickingDefecto[]>([])
    const [impresoras, setImpresoras] = useState<Impresoras[]>([])
    const [ipImpresora, setIpImpresora] = useState('')
    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [descargando, setDescargando] = useState(false)
    const [imprimiendo, setImprimiendo] = useState(false)
    const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'ok', texto: string } | null>(null)
    const consultaActual = useRef(0)

    const setFiltro = <K extends keyof Filtros>(key: K, valor: Filtros[K]) => setFiltros(f => ({ ...f, [key]: valor }))

    const getData = async (pagina: number, f: Filtros) => {
        const consulta = ++consultaActual.current
        setCargando(true)
        setMensaje(null)
        try {
            const params = aParametros(f, pagina, FILAS_POR_PAGINA)
            const [lista, ref] = await Promise.all([
                WmSApi.post<ListTelasFilter[]>('MWMS_RecTela/GetListTelasFilter', params).then(r => r.data),
                // Totales de la referencia (como antes, solo si se filtra por referencia)
                f.reference
                    ? WmSApi.post<TelasFilterByReference>('MWMS_RecTela/GetListTelasFilterByReference', params).then(r => r.data).catch(() => null)
                    : Promise.resolve(null),
            ])
            if (consulta !== consultaActual.current) return
            setData(lista)
            setTotalRegistros(lista[0]?.totalRecords ?? 0)
            setPorReferencia(ref)
            setPaginaActual(pagina)
            setConsultado(true)
        } catch (err) {
            if (consulta !== consultaActual.current) return
            console.log(err)
            setMensaje({ tipo: 'error', texto: 'Error al consultar los rollos.' })
        }
        setCargando(false)
    }

    // Catálogos (defectos e impresoras) y carga inicial
    useEffect(() => {
        WmSApi.get<PickingDefecto[]>('MWMS_RecTela/GetTelaPickingDefecto').then(r => setDefectos(r.data)).catch(err => console.log(err))
        WmSApi.get<Impresoras[]>('Impresoras').then(r => setImpresoras(r.data)).catch(err => console.log(err))
        getData(1, FILTROS_INICIALES)
    }, []) // eslint-disable-line react-hooks/exhaustive-deps

    const buscar = () => {
        setAplicados(filtros)
        getData(1, filtros)
    }
    const limpiar = () => {
        setFiltros(FILTROS_INICIALES)
        setAplicados(FILTROS_INICIALES)
        getData(1, FILTROS_INICIALES)
    }

    const descargarExcel = async () => {
        setDescargando(true)
        try {
            const todos = (await WmSApi.post<ListTelasFilter[]>('MWMS_RecTela/GetListTelasFilter',
                aParametros(aplicados, 1, Math.max(totalRegistros, 1)))).data
            const filas = todos.map(t => ({
                'Diario': t.journalid,
                'Importación': t.inventBatchId,
                'Artículo': t.itemId,
                'Referencia': t.reference,
                'Color': t.nameColor,
                'Número de rollo': t.inventserialid,
                'Número de rollo proveedor': t.vendroll,
                'Configuración': t.configid,
                'Cantidad': t.qty,
                'Ubicación': t.location,
                'Descripción del Defecto': t.descriptionDefecto,
                'Escaneado': t.is_scanning ? 'Sí' : 'No',
                'Fecha de Actualización': fechaHora(t.update_date) ?? '',
                'Escaneado por': t.user,
                'Proveedor': t.nameProveedor,
            }))
            const wb = XLSX.utils.book_new()
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Datos')
            const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
            saveAs(new Blob([buffer], { type: 'application/octet-stream' }), `RecepcionTelas-${new Date().getTime()}.xlsx`)
        } catch (err) {
            console.log(err)
            setMensaje({ tipo: 'error', texto: 'No se pudo descargar el Excel.' })
        }
        setDescargando(false)
    }

    // Igual que antes: imprime las etiquetas de todos los rollos ESCANEADOS que cumplen los filtros
    const imprimir = async () => {
        if (!ipImpresora) return
        setImprimiendo(true)
        setMensaje(null)
        try {
            const params = { ...aParametros(aplicados, 1, Math.max(totalRegistros, 1)), isScanning: true }
            const rollos = (await WmSApi.post<ListTelasFilter[]>('MWMS_RecTela/GetListTelasFilter', params)).data
            await WmSApi.post(`MWMS_RecTela/PostPrintEtiquetasTela/${ipImpresora}`, rollos)
            setMensaje({ tipo: 'ok', texto: `Se enviaron ${numero(rollos.length)} etiquetas a la impresora.` })
        } catch (err) {
            console.log(err)
            setMensaje({ tipo: 'error', texto: 'No se pudo imprimir la etiqueta. Si el problema persiste, contacte con soporte.' })
        }
        setImprimiendo(false)
    }

    const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(FILTROS_INICIALES) || JSON.stringify(aplicados) !== JSON.stringify(FILTROS_INICIALES)
    const totalPaginas = Math.max(1, Math.ceil(totalRegistros / FILAS_POR_PAGINA))

    const columnas: ColumnConfig<ListTelasFilter>[] = useMemo(() => [
        { header: 'Diario', render: t => <><span className="gen-td-id">{t.journalid}</span>{t.nameProveedor && <span className="rt-sub">{t.nameProveedor}</span>}</> },
        { header: 'Importación', render: t => <span className="rt-nowrap">{t.inventBatchId}</span> },
        { header: 'Artículo', render: t => <><span className="rt-nowrap">{t.itemId}</span>{t.reference && <span className="rt-sub">Ref. {t.reference}</span>}</> },
        { header: 'Color', accessor: 'nameColor' },
        { header: 'Rollo', render: t => <><span className="rt-nowrap rt-fuerte">{t.inventserialid}</span>{t.vendroll && <span className="rt-sub">Prov. {t.vendroll}</span>}</> },
        { header: 'Config.', render: t => t.configid ? t.configid : <span className="rt-vacio">—</span> },
        { header: 'Cantidad', align: 'right', render: t => numero(t.qty, 2) },
        { header: 'Ubicación', render: t => t.location ? <span className="rt-ubicacion">{t.location}</span> : <span className="rt-vacio">—</span> },
        { header: 'Defecto', render: t => t.descriptionDefecto ? <span className="rt-badge rt-badge--defecto">{t.descriptionDefecto}</span> : <span className="rt-vacio">—</span> },
        {
            header: 'Escaneo',
            render: t => t.is_scanning
                ? <><span className="rt-badge rt-badge--ok">Escaneado</span>{(t.user || fechaHora(t.update_date)) && <span className="rt-sub">{[t.user, fechaHora(t.update_date)].filter(Boolean).join(' · ')}</span>}</>
                : <span className="rt-badge rt-badge--pendiente">Pendiente</span>
        },
    ], [])

    const estadoHeader = cargando ? 'consultando' : data.length > 0 ? 'datos' : consultado ? 'vacio' : undefined

    return (
        <div className="gen-page-root">
            <div className="gen-container">
                <HeaderGenerico
                    titulo="Recepción de Telas"
                    subtitulo="Rollos de los diarios de recepción: escaneo, ubicación, defectos e impresión de etiquetas."
                    icono={<Layers size={20} />}
                    estado={estadoHeader}
                />

                {mensaje && (
                    <div className={`rt-alerta rt-alerta--${mensaje.tipo}`}>
                        <span>{mensaje.texto}</span>
                        <button onClick={() => setMensaje(null)} aria-label="Cerrar"><IcoX /></button>
                    </div>
                )}

                <section className="gen-upload-card-header">
                    <form className="rt-filtros" onSubmit={e => { e.preventDefault(); buscar() }}>
                        <div className="rt-filtros-grid">
                            {CAMPOS.map(c => (
                                <div className="gen-filtro-grupo" key={c.key}>
                                    <label htmlFor={`rt-${c.key}`}>{c.label}</label>
                                    <input id={`rt-${c.key}`} value={filtros[c.key]} placeholder={c.placeholder}
                                        onChange={e => setFiltro(c.key, e.target.value)} />
                                </div>
                            ))}
                            <div className="gen-filtro-grupo">
                                <label htmlFor="rt-defecto">Defecto</label>
                                <select id="rt-defecto" value={filtros.defecto} onChange={e => setFiltro('defecto', e.target.value)}>
                                    <option value="">Todos</option>
                                    {defectos.map(d => <option key={d.telaPickingDefectoId} value={d.telaPickingDefectoId}>{d.descriptionDefecto}</option>)}
                                </select>
                            </div>
                            <div className="gen-filtro-grupo">
                                <label htmlFor="rt-escaneado">Escaneado</label>
                                <select id="rt-escaneado" value={filtros.escaneado} onChange={e => setFiltro('escaneado', e.target.value as Filtros['escaneado'])}>
                                    <option value="">Todos</option>
                                    <option value="si">Escaneados</option>
                                    <option value="no">Pendientes</option>
                                </select>
                            </div>
                        </div>

                        <div className="rt-acciones">
                            <div className="rt-acciones-grupo">
                                <button type="submit" className="gen-btn-submit" disabled={cargando}>
                                    {cargando ? <Spinner size={15} /> : <Search size={15} />}
                                    <span>{cargando ? 'Buscando…' : 'Buscar'}</span>
                                </button>
                                <button type="button" className="gen-btn-limpiar" onClick={limpiar} disabled={!hayFiltros || cargando}>
                                    Limpiar filtros
                                </button>
                                <button type="button" className="gen-btn-outline" onClick={descargarExcel} disabled={descargando || totalRegistros === 0}
                                    title="Descarga todos los rollos que cumplen los filtros">
                                    {descargando ? <Spinner size={15} /> : <IcoDownload />}
                                    <span>{descargando ? 'Descargando…' : 'Descargar Excel'}</span>
                                </button>
                            </div>
                            <div className="rt-acciones-grupo rt-impresion" title="Imprime las etiquetas de los rollos escaneados que cumplen los filtros">
                                <select aria-label="Impresora" value={ipImpresora} onChange={e => setIpImpresora(e.target.value)}>
                                    <option value="">Seleccione impresora…</option>
                                    {impresoras.map(i => <option key={i.iM_IPPRINTER} value={i.iM_IPPRINTER}>{i.iM_DESCRIPTION_PRINTER}</option>)}
                                </select>
                                <button type="button" className="gen-btn-outline" onClick={imprimir} disabled={!ipImpresora || imprimiendo}>
                                    {imprimiendo ? <Spinner size={15} /> : <Printer size={15} />}
                                    <span>{imprimiendo ? 'Imprimiendo…' : 'Imprimir'}</span>
                                </button>
                            </div>
                        </div>
                    </form>
                </section>

                {porReferencia && (
                    <div className="rt-kpis">
                        <div className="rt-kpi">
                            <span className="rt-kpi__label">Cantidad · Ref. {aplicados.reference}</span>
                            <span className="rt-kpi__valor">{numero(porReferencia.totalCantidad, 2)}</span>
                            <span className="rt-kpi__nota">yd / lbs</span>
                        </div>
                        <div className="rt-kpi">
                            <span className="rt-kpi__label">Rollos · Ref. {aplicados.reference}</span>
                            <span className="rt-kpi__valor">{numero(porReferencia.totalRollos)}</span>
                            <span className="rt-kpi__nota">rollos</span>
                        </div>
                    </div>
                )}

                <TablaGenerica
                    columns={columnas}
                    data={data}
                    keyExtractor={(t, i) => `${t.inventserialid}|${t.tela_picking_id}|${i}`}
                    paginaActual={paginaActual}
                    totalPaginas={totalPaginas}
                    totalRegistros={totalRegistros}
                    onPaginaChange={p => getData(p, aplicados)}
                    emptyMessage={cargando ? 'Consultando…' : 'No hay rollos para estos filtros.'}
                />
            </div>
        </div>
    )
}

export default ReceptionTela
