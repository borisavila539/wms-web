
import React, { useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Boxes, ChevronDown, LucideIcon, Menu, Package, Scale, Tags, Truck, Warehouse, X } from 'lucide-react';
import RecepcionUbicacionCajas from '../Screens/BodegaPT/RecepcionUbicaiconCajas/RecepcionUbicacionCajas';
import DeclaracionEnvio from '../Screens/Despachos/DeclaracionEnvio/DeclaracionEnvio';
import ControlCajasEtiquetas from '../Screens/BodegaPT/ControlCajasEtiquetas/ControlCajasEtiquetas';
import GeneracionCodigosPreciosScreen from '../Screens/GeneracionPreciosCodigos/GeneracionCodigosPreciosScreen';
import ConfiguracionPrecioCodigosScreen from '../Screens/GeneracionPreciosCodigos/ConfiguracionPrecioCodigosScreen';
import ImpresionEtiquetaPreciosScreen from '../Screens/GeneracionPreciosCodigos/ImpresionEtiquetaPreciosScreen';
import ClientesGeneracionPreciosScreen from '../Screens/GeneracionPreciosCodigos/ClientesGeneracionPreciosScreen';
import TrackingPedidosScreen from '../Screens/Despachos/TrackingPedidos/TrackingPedidosScreen';
import ReceptionTela from '../Screens/Inventario/ReceptionTela/ReceptionTela';
import { ConsultaRollosPorAlmacen } from '../Screens/Inventario/ConsultaRollosPorAlmacen/ConsultaRollosPorAlmacen';

// TypeScript may not have type declarations for CSS imports in this project setup.
// Ignore the missing module error for this side-effect import.
// @ts-ignore
import './Navigation.css';
import { DespachoImport } from '../Screens/Despachos/GenerarDespachoPorPantilla/DespachoImport';
import ConsultaDespacho from '../Screens/Despachos/ConsultarDespacho/ConsultaDespacho';
import RecepcionFacturasCDScreen from '../Screens/BodegaPT/RecepcionFacturasCD/RecepcionFacturasCDScreen';
import AuditoriaInternaDashboardScreen from '../Screens/BodegaPT/AuditoriaInterna/AuditoriaInternaDashboardScreen';
import ComparativoMBAXScreen from '../Screens/MB/ComparativoMBAXScreen';
import LiberarCajasMBScreen from '../Screens/MB/LiberarCajasMBScreen';

// Menú lateral agrupado por módulo (mismas rutas de siempre). Cada sección se puede colapsar.
// El ícono identifica al módulo; las páginas de adentro van solo con texto.
interface ItemMenu { to: string, label: string }
interface SeccionMenu { titulo: string, icon: LucideIcon, items: ItemMenu[] }

const MENU: SeccionMenu[] = [
    {
        titulo: 'Inventario',
        icon: Package,
        items: [
            { to: 'ConsultaRollosPorAlmacen', label: 'Consulta rollos por almacén' },
            { to: 'ReceptionTela', label: 'Recepción de telas' },
        ],
    },
    {
        titulo: 'Bodega PT',
        icon: Boxes,
        items: [
            { to: 'RecepcionUbicacionCajas', label: 'Recepción ubicación cajas' },
            { to: 'ControlCajasEtiquetado', label: 'Control cajas etiquetado' },
            { to: 'AuditoriaInterna', label: 'Auditoría interna de cajas' },
            { to: 'RecepcionFacturasCD', label: 'Recepción facturas en CD' },
        ],
    },
    {
        titulo: 'Despachos',
        icon: Truck,
        items: [
            { to: 'DespachoImport', label: 'Generación de despacho contratista' },
            { to: 'ConsultaDespacho', label: 'Consulta despacho de contratista' },
            { to: 'DeclaracionEnvio', label: 'Declaración de envío' },
            { to: 'TrackingPedidos', label: 'Tracking de pedidos' },
        ],
    },
    {
        titulo: 'Generación de precios',
        icon: Tags,
        items: [
            { to: 'EtiquetaPrecio', label: 'Impresión etiquetas precio' },
            { to: 'GeneracionCodigoPrecio', label: 'Plantilla creación artículo' },
            { to: 'ConfiguracionPrecioCodigos', label: 'Configuración precios códigos' },
            { to: 'ClientesgeneracionPrecio', label: 'Clientes generación precio' },
        ],
    },
    {
        titulo: 'Mott & Bow',
        icon: Scale,
        items: [
            { to: 'ComparativoMBAX', label: 'Comparativo MB vs AX' },
            { to: 'LiberarCajasMB', label: 'Liberar cajas despacho MB' },
        ],
    },
];

export const Navigation = () => {
    const [isSidebarOpen, setSidebarOpen] = useState(false);
    const location = useLocation();
    const esActivo = (to: string) => location.pathname === `/Menu/${to}`;
    const seccionDe = (pathname: string) => MENU.find(s => s.items.some(i => pathname === `/Menu/${i.to}`))?.titulo;

    // Secciones abiertas: se recuerdan en este navegador; si no hay nada guardado,
    // arranca abierta solo la sección de la pantalla actual.
    const [abiertas, setAbiertas] = useState<Record<string, boolean>>(() => {
        try {
            const guardado = localStorage.getItem('wms-menu-secciones')
            if (guardado) return JSON.parse(guardado)
        } catch { /* sin almacenamiento disponible */ }
        const actual = seccionDe(window.location.pathname)
        return actual ? { [actual]: true } : {}
    });
    const toggleSeccion = (titulo: string) => setAbiertas(a => {
        const nuevo = { ...a, [titulo]: !a[titulo] }
        try { localStorage.setItem('wms-menu-secciones', JSON.stringify(nuevo)) } catch { /* ignorar */ }
        return nuevo
    });
    // La sección de la pantalla actual siempre queda abierta (p. ej. al entrar por un enlace directo)
    useEffect(() => {
        const actual = seccionDe(location.pathname)
        if (actual) setAbiertas(a => (a[actual] ? a : { ...a, [actual]: true }))
    }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

    const toggleSidebar = () => {
        if (isSidebarOpen) {
            const sidebarElement = document.querySelector('.sidebar');
            if (sidebarElement) {
                sidebarElement.classList.add('closing');
            }
            setTimeout(() => {
                setSidebarOpen(false);
                const sidebarElement = document.querySelector('.sidebar');
                if (sidebarElement) {
                    sidebarElement.classList.remove('closing');
                }
            }, 50);
        } else {
            setSidebarOpen(true);
        }
    };

    return (
        <div className="dashboard-container">
            <nav className={`sidebar ${isSidebarOpen ? 'open' : ''}`} aria-label="Menú principal">
                <div className="sidebar-marca">
                    <span className="sidebar-marca__icono"><Warehouse size={20} /></span>
                    <div>
                        <span className="sidebar-marca__titulo">WMS</span>
                        <span className="sidebar-marca__sub">Intermoda</span>
                    </div>
                    <button type="button" className="sidebar-cerrar" onClick={toggleSidebar} aria-label="Cerrar menú">
                        <X size={18} />
                    </button>
                </div>

                <div className="sidebar-secciones">
                    {MENU.map(seccion => {
                        const abierta = !!abiertas[seccion.titulo]
                        const tieneActiva = seccion.items.some(i => esActivo(i.to))
                        return (
                            <div className="sidebar-seccion" key={seccion.titulo}>
                                <button type="button" onClick={() => toggleSeccion(seccion.titulo)} aria-expanded={abierta}
                                    className={`sidebar-seccion__titulo ${tieneActiva ? 'sidebar-seccion__titulo--activa' : ''}`}>
                                    <seccion.icon size={18} className="sidebar-seccion__icono" />
                                    <span className="sidebar-seccion__texto">{seccion.titulo}</span>
                                    <ChevronDown size={15} className={`arrow ${abierta ? 'open' : ''}`} />
                                </button>
                                {abierta && (
                                    <div className="sidebar-paginas">
                                        {seccion.items.map(item => (
                                            <Link key={item.to} to={item.to} onClick={toggleSidebar}
                                                className={`sidebar-item ${esActivo(item.to) ? 'active' : ''}`}>
                                                <span className="sidebar-item__texto">{item.label}</span>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            </nav>
            {/* Fondo oscuro detrás del menú en pantallas angostas; clic para cerrar */}
            {isSidebarOpen && <div className="sidebar-fondo" onClick={toggleSidebar} />}

            <div className={`main-content ${isSidebarOpen ? '' : 'shrink'}`}>
                {!isSidebarOpen && (
                    <button type="button" className="hamburger" onClick={toggleSidebar} aria-label="Abrir menú">
                        <Menu size={20} />
                    </button>
                )}
                <Routes>
                    <Route path="Menu" element={<ConsultaRollosPorAlmacen />} />
                    <Route path="" element={<RecepcionUbicacionCajas />} />
                    <Route path="RecepcionUbicacionCajas" element={<RecepcionUbicacionCajas />} />
                    <Route path="DeclaracionEnvio" element={<DeclaracionEnvio />} />
                    <Route path="ControlCajasEtiquetado" element={<ControlCajasEtiquetas />} />
                    <Route path="GeneracionCodigoPrecio" element={<GeneracionCodigosPreciosScreen />} />
                    <Route path="ConfiguracionPrecioCodigos" element={<ConfiguracionPrecioCodigosScreen />} />
                    <Route path="EtiquetaPrecio" element={<ImpresionEtiquetaPreciosScreen />} />
                    <Route path="ClientesgeneracionPrecio" element={<ClientesGeneracionPreciosScreen />} />
                    <Route path="TrackingPedidos" element={<TrackingPedidosScreen />} />
                    <Route path="ReceptionTela" element={<ReceptionTela />} />
                    <Route path="ConsultaRollosPorAlmacen" element={<ConsultaRollosPorAlmacen />} />
                    <Route path='DespachoImport' element = {<DespachoImport/>}/>
                    <Route path='ConsultaDespacho' element = {<ConsultaDespacho/>}/>
                    <Route path='RecepcionFacturasCD' element={<RecepcionFacturasCDScreen />} />
                    <Route path='AuditoriaInterna' element={<AuditoriaInternaDashboardScreen />} />
                    <Route path='ComparativoMBAX' element={<ComparativoMBAXScreen />} />
                    <Route path='LiberarCajasMB' element={<LiberarCajasMBScreen />} />
                </Routes>
            </div>
        </div>
    );
};

