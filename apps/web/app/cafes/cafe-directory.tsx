'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Cafe } from '@cafequest/types';
import { distanceMeters, formatDistance, type GeoPoint } from '@cafequest/domain';
import { CafeMapLoader } from '../../components/cafe-map-loader';
import { ArrowRightIcon, ListIcon, MapIcon, MapPinIcon, SearchIcon } from '../../components/icons';

type ViewMode = 'split' | 'map' | 'list';

export function CafeDirectory({ cafes }: { cafes: Cafe[] }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [view, setView] = useState<ViewMode>('split');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<GeoPoint | null>(null);
  const [sortByDistance, setSortByDistance] = useState(false);

  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of cafes) {
      if (c.category) set.add(c.category);
    }
    return Array.from(set).sort();
  }, [cafes]);

  const distanceById = useMemo(() => {
    const map = new Map<string, number>();
    if (!userLocation) return map;
    for (const c of cafes) {
      if (c.lat !== null && c.lng !== null) {
        map.set(c.id, distanceMeters(userLocation, { lat: c.lat, lng: c.lng }));
      }
    }
    return map;
  }, [cafes, userLocation]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = cafes.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.address?.toLowerCase().includes(q) ?? false) ||
        (c.category?.toLowerCase().includes(q) ?? false)
      );
    });

    if (sortByDistance && userLocation) {
      return [...list].sort((a, b) => {
        const da = distanceById.get(a.id) ?? Number.POSITIVE_INFINITY;
        const db = distanceById.get(b.id) ?? Number.POSITIVE_INFINITY;
        return da - db;
      });
    }
    return list;
  }, [cafes, query, category, sortByDistance, userLocation, distanceById]);

  // Clear selection when filters hide the currently selected café.
  useEffect(() => {
    if (selectedId && !filtered.some((c) => c.id === selectedId)) {
      setSelectedId(null);
    }
  }, [filtered, selectedId]);

  // Scroll the matching card into view when a map pin is clicked in split view.
  useEffect(() => {
    if (!selectedId || view !== 'split') return;
    const node = cardRefs.current.get(selectedId);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedId, view]);

  function handleLocate(loc: GeoPoint) {
    setUserLocation(loc);
    setSortByDistance(true);
  }

  function renderCard(c: Cafe, showPinButton: boolean) {
    const isSelected = selectedId === c.id;
    const dist = distanceById.get(c.id);
    const hasCoords = c.lat !== null && c.lng !== null;

    return (
      <article
        key={c.id}
        ref={(node) => {
          if (node) cardRefs.current.set(c.id, node);
          else cardRefs.current.delete(c.id);
        }}
        className={isSelected ? 'cafe-card cafe-card--selected' : 'cafe-card'}
      >
        <div>
          <div className="row-split">
            <h3>
              <Link href={`/cafes/${c.id}`} className="cafe-card__title-link">
                {c.name}
              </Link>
            </h3>
            {c.category && <span className="chip">{c.category}</span>}
          </div>
          {c.address && <p className="addr">{c.address}</p>}
        </div>
        <div className="cafe-card__foot">
          <span className="cafe-card__meta">
            {dist !== undefined && (
              <span className="chip chip--linen mono">{formatDistance(dist)}</span>
            )}
            <span className="mono">
              {hasCoords ? `${c.lat!.toFixed(4)}, ${c.lng!.toFixed(4)}` : 'QR check-in'}
            </span>
          </span>
          <span className="cafe-card__actions">
            {showPinButton && hasCoords && (
              <button
                type="button"
                className="pin-focus-btn"
                aria-label={`Highlight ${c.name} on map`}
                aria-pressed={isSelected}
                onClick={() => setSelectedId(isSelected ? null : c.id)}
              >
                <MapPinIcon size={14} />
                Pin
              </button>
            )}
            <Link href={`/cafes/${c.id}`} className="cafe-card__cta">
              Details
              <ArrowRightIcon size={14} />
            </Link>
          </span>
        </div>
      </article>
    );
  }

  return (
    <>
      <div className="filter-bar">
        <div className="search-wrap">
          <SearchIcon size={17} />
          <input
            type="search"
            className="search-input"
            aria-label="Search cafés"
            placeholder="Search by name or street…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="filter-bar__right">
          <div className="view-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              className="view-toggle__btn view-toggle__btn--desktop"
              aria-pressed={view === 'split'}
              onClick={() => setView('split')}
            >
              <MapIcon size={15} />
              Split
            </button>
            <button
              type="button"
              className="view-toggle__btn"
              aria-pressed={view === 'map'}
              onClick={() => setView('map')}
            >
              <MapIcon size={15} />
              Map
            </button>
            <button
              type="button"
              className="view-toggle__btn"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <ListIcon size={15} />
              List
            </button>
          </div>
        </div>
      </div>

      <div className="filter-subbar">
        {categories.length > 0 && (
          <div className="pill-row" role="group" aria-label="Filter by category">
            <button
              type="button"
              className="filter-pill"
              aria-pressed={category === 'all'}
              onClick={() => setCategory('all')}
            >
              All ({cafes.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className="filter-pill"
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
              >
                {cat.replace('-', ' ')}
              </button>
            ))}
          </div>
        )}

        {userLocation && (
          <button
            type="button"
            className="filter-pill"
            aria-pressed={sortByDistance}
            onClick={() => setSortByDistance((prev) => !prev)}
          >
            {sortByDistance ? 'Sorted by nearest ×' : 'Sort by nearest'}
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-card">
          <p className="muted" style={{ margin: 0 }}>
            No cafés match your filter. Try clearing the search or choosing another category.
          </p>
        </div>
      ) : view === 'map' ? (
        <div className="map-full-wrap">
          <CafeMapLoader
            cafes={filtered}
            selectedId={selectedId}
            onSelect={setSelectedId}
            userLocation={userLocation}
            onLocate={handleLocate}
            height="min(620px, calc(100vh - 240px))"
          />
        </div>
      ) : view === 'split' ? (
        <div className="map-split">
          <div className="map-split__map">
            <CafeMapLoader
              cafes={filtered}
              selectedId={selectedId}
              onSelect={setSelectedId}
              userLocation={userLocation}
              onLocate={handleLocate}
              height="min(620px, calc(100vh - 200px))"
            />
          </div>
          <div className="map-list-col">{filtered.map((c) => renderCard(c, true))}</div>
        </div>
      ) : (
        <div className="cafe-grid">{filtered.map((c) => renderCard(c, false))}</div>
      )}
    </>
  );
}
