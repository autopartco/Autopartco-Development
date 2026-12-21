import { useEffect, useRef, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { trackAdImpression } from '@/features/marketplace/lib/ad-events'
import type { MapArea, MapBranch } from '../../api/types'
import {
  clusterInScreen,
  createBranchElement,
  createClusterElement,
  createPopupContent,
  createUserElement,
  EXACT_FIT_NEAREST,
  GRAPHITE,
  IMPRESSION_VISIBLE_MS,
  OVERLAP_SHIFT_PX,
  prefersReducedMotion,
  RED,
  toBounds,
  type Cluster,
  type MapInstance,
  type MapLibreModule,
  type MarkerInstance,
} from './map-elements'

interface MapMarkersOptions {
  mapRef: RefObject<MapInstance | null>
  libRef: RefObject<MapLibreModule | null>
  areaRef: RefObject<MapArea>
  mapReady: boolean
  branches: MapBranch[] | undefined
  area: MapArea
  user: MapArea['user']
}

export function useMapMarkers({ mapRef, libRef, areaRef, mapReady, branches, area, user }: MapMarkersOptions) {
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  })

  // Marcadores, grupos, popups y cámara: se actualizan al cambiar área o sedes sin recrear el mapa. Los grupos se
  // recalculan al terminar cada movimiento (el agrupamiento depende del zoom).
  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!mapReady || !map || !lib || !branches) return
    const go = (path: string) => void navigateRef.current(path)
    const reduced = prefersReducedMotion()
    const popup = new lib.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 20,
      maxWidth: '260px',
      className: 'ap-map-popup',
      focusAfterOpen: false,
    })
    const recommended = branches.filter((branch) => branch.recommended)
    const regular = branches.filter((branch) => !branch.recommended)

    // Sedes con marcador propio en este momento, en orden de tabulación (recomendados primero). Los recomendados
    // se agrupan solo entre sí, para que nunca queden ocultos dentro de un grupo de sedes normales.
    let shown: { branch: MapBranch; button: HTMLButtonElement }[] = []
    const fixedMarkers: MarkerInstance[] = []
    let dynamicMarkers: MarkerInstance[] = []
    let currentKey: string | undefined
    let pinnedKey: string | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const cancelHide = () => clearTimeout(timer)
    const indexOf = (key: string | undefined) => (key === undefined ? -1 : shown.findIndex((entry) => entry.branch.key === key))

    const setActive = (key: string | undefined, active: boolean) => {
      const entry = shown[indexOf(key)]
      if (!entry) return
      entry.button.setAttribute('aria-expanded', String(active))
      const disc = entry.button.firstElementChild as HTMLElement | null
      if (disc) {
        disc.style.background = active ? RED : GRAPHITE
        disc.style.boxShadow = active ? '0 0 0 4px rgba(201,39,44,0.25)' : 'none'
      }
    }
    const hide = () => {
      cancelHide()
      if (currentKey === undefined) return
      setActive(currentKey, false)
      currentKey = undefined
      popup.remove()
    }
    const scheduleHide = (key: string) => {
      cancelHide()
      timer = setTimeout(() => {
        if (currentKey === key && pinnedKey !== key) hide()
      }, 150)
    }
    const inside = (target: EventTarget | null, key: string) =>
      target instanceof Node && (popup.getElement()?.contains(target) || shown[indexOf(key)]?.button.contains(target))
    const show = (branch: MapBranch) => {
      cancelHide()
      if (currentKey === branch.key) return
      hide()
      const key = branch.key
      currentKey = key
      popup
        .setLngLat([branch.point.lng, branch.point.lat])
        .setDOMContent(createPopupContent(branch, areaRef.current.label, go))
        .addTo(map)
      const element = popup.getElement()
      element.addEventListener('mouseenter', cancelHide)
      element.addEventListener('mouseleave', () => scheduleHide(key))
      element.addEventListener('focusout', (event) => {
        if (pinnedKey !== key && !inside(event.relatedTarget, key)) hide()
      })
      element.querySelector('a')?.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return
        const index = indexOf(key)
        if (event.shiftKey) {
          event.preventDefault()
          shown[index]?.button.focus({ preventScroll: true })
        } else if (shown[index + 1]) {
          event.preventDefault()
          shown[index + 1].button.focus({ preventScroll: true })
        }
      })
      setActive(key, true)
    }

    const branchMarker = (branch: MapBranch, offset: [number, number] = [0, 0]): MarkerInstance => {
      const button = createBranchElement(branch)
      const key = branch.key
      button.addEventListener('mouseenter', () => {
        if (pinnedKey !== key) pinnedKey = undefined
        show(branch)
      })
      button.addEventListener('mouseleave', () => scheduleHide(key))
      button.addEventListener('focus', () => {
        if (pinnedKey !== key) pinnedKey = undefined
        show(branch)
      })
      button.addEventListener('blur', (event) => {
        if (pinnedKey !== key && !inside(event.relatedTarget, key)) hide()
      })
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab' || event.shiftKey || currentKey !== key) return
        const link = popup.getElement()?.querySelector('a')
        if (!link) return
        event.preventDefault()
        link.focus({ preventScroll: true })
      })
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        if (pinnedKey === key) {
          pinnedKey = undefined
          hide()
        } else {
          pinnedKey = key
          show(branch)
        }
      })
      shown.push({ branch, button })
      const marker = new lib.Marker({ element: button, offset })
        .setLngLat([branch.point.lng, branch.point.lat])
        .addTo(map)
      // Los recomendados quedan por encima de grupos y sedes normales.
      if (branch.recommended) marker.getElement().style.zIndex = '2'
      return marker
    }

    const clusterMarker = (cluster: Cluster, isRecommended: boolean, offset: [number, number] = [0, 0]): MarkerInstance => {
      const button = createClusterElement(cluster.members.length, isRecommended)
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        const bounds = new lib.LngLatBounds()
        for (const member of cluster.members) bounds.extend([member.point.lng, member.point.lat])
        map.fitBounds(bounds, {
          padding: 48,
          maxZoom: Math.max(map.getZoom() + 2, 14),
          duration: reduced ? 0 : 400,
        })
      })
      const marker = new lib.Marker({ element: button, offset }).setLngLat(map.unproject([cluster.x, cluster.y])).addTo(map)
      if (isRecommended) marker.getElement().style.zIndex = '2'
      return marker
    }

    if (user) {
      fixedMarkers.push(new lib.Marker({ element: createUserElement() }).setLngLat([user.lng, user.lat]).addTo(map))
    }

    const renderRegular = () => {
      const keep = currentKey
      for (const marker of dynamicMarkers) marker.remove()
      dynamicMarkers = []
      shown = []
      const featured = clusterInScreen(map, recommended)
      for (const cluster of featured) {
        dynamicMarkers.push(cluster.members.length === 1 ? branchMarker(cluster.members[0]) : clusterMarker(cluster, true))
      }
      for (const cluster of clusterInScreen(map, regular)) {
        const covered = featured.some((top) => Math.hypot(top.x - cluster.x, top.y - cluster.y) < OVERLAP_SHIFT_PX)
        const offset: [number, number] = covered ? [OVERLAP_SHIFT_PX, 0] : [0, 0]
        dynamicMarkers.push(
          cluster.members.length === 1 ? branchMarker(cluster.members[0], offset) : clusterMarker(cluster, false, offset),
        )
      }
      // El popup abierto sigue si su sede conserva marcador propio; si quedó dentro de un grupo, se cierra.
      if (keep === undefined) return
      if (indexOf(keep) < 0) {
        currentKey = undefined
        pinnedKey = undefined
        popup.remove()
      } else {
        setActive(keep, true)
      }
    }

    const onMapClick = (event: { originalEvent: MouseEvent }) => {
      const target = event.originalEvent.target
      if (target instanceof Element && target.closest('.maplibregl-marker, .maplibregl-popup')) return
      pinnedKey = undefined
      hide()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || currentKey === undefined) return
      const button = shown[indexOf(currentKey)]?.button
      pinnedKey = undefined
      hide()
      button?.focus({ preventScroll: true })
    }

    // Impresión de recomendados: mapa visible (≥ 50 %) y en reposo durante 1 s, con la sede dentro del encuadre.
    const container = map.getContainer()
    let containerVisible = false
    let impressionTimer: ReturnType<typeof setTimeout> | undefined
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? undefined
        : new IntersectionObserver(
            ([entry]) => {
              containerVisible = !!entry?.isIntersecting && entry.intersectionRatio >= 0.5
            },
            { threshold: [0, 0.5, 1] },
          )
    observer?.observe(container)
    const onIdle = () => {
      if (recommended.length === 0) return
      clearTimeout(impressionTimer)
      impressionTimer = setTimeout(() => {
        if (!containerVisible || document.visibilityState !== 'visible') return
        const view = map.getBounds()
        for (const branch of recommended) {
          if (branch.adImpressionToken && view.contains([branch.point.lng, branch.point.lat])) {
            trackAdImpression(branch.adImpressionToken)
          }
        }
      }, IMPRESSION_VISIBLE_MS)
    }

    map.on('click', onMapClick)
    map.on('moveend', renderRegular)
    map.on('idle', onIdle)
    container.addEventListener('keydown', onKeyDown)

    const duration = reduced ? 0 : 400
    if (branches.length === 0 && !user) {
      map.fitBounds(toBounds(area), { duration })
    } else {
      // Con ubicación exacta, encuadra al usuario y sus sedes más cercanas; en zona, todas las sedes.
      const framed = user ? [...recommended, ...regular.slice(0, EXACT_FIT_NEAREST)] : branches
      const bounds = new lib.LngLatBounds()
      for (const branch of framed) bounds.extend([branch.point.lng, branch.point.lat])
      if (user) bounds.extend([user.lng, user.lat])
      map.fitBounds(bounds, { padding: { top: 40, right: 56, bottom: 48, left: 32 }, maxZoom: 14, duration })
    }
    renderRegular()
    return () => {
      hide()
      popup.remove()
      clearTimeout(impressionTimer)
      observer?.disconnect()
      map.off('click', onMapClick)
      map.off('moveend', renderRegular)
      map.off('idle', onIdle)
      container.removeEventListener('keydown', onKeyDown)
      for (const marker of [...fixedMarkers, ...dynamicMarkers]) marker.remove()
    }
  }, [mapReady, branches, area, user])
}
