import React, { useState, useEffect, useRef, useMemo } from "react";

export interface VirtualListProps<T> {
  items: T[];
  itemHeight: number;
  containerHeight?: number | string;
  overscan?: number;
  threshold?: number;
  renderItem: (item: T, index: number) => React.ReactNode;
  keyExtractor: (item: T, index: number) => string | number;
  className?: string;
  ariaLabel?: string;
}

/**
 * VirtualList — Zero-Dependency 60 FPS Virtualization Primitive
 * Adheres to The Flagship Design Constitution:
 * - Automatically virtualizes lists when row count > threshold (default 100)
 * - Renders normally for <= 100 rows without layout penalty
 * - Preserves scroll position and handles dynamic viewport resizing
 * - Accessible with proper ARIA grid/feed roles and keyboard focus
 */
export function VirtualList<T>({
  items,
  itemHeight,
  containerHeight = "70vh",
  overscan = 5,
  threshold = 100,
  renderItem,
  keyExtractor,
  className = "",
  ariaLabel = "শিক্ষার্থী তালিকা",
}: VirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  const shouldVirtualize = items.length > threshold;

  useEffect(() => {
    if (!shouldVirtualize || !containerRef.current) {
      setScrollTop(0);
      return;
    }

    const el = containerRef.current;
    setScrollTop(el.scrollTop);
    setViewportHeight(el.clientHeight || 600);

    const handleScroll = () => {
      setScrollTop(el.scrollTop);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setViewportHeight(entry.contentRect.height);
        }
      });
      resizeObserver.observe(el);
    }

    el.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      el.removeEventListener("scroll", handleScroll);
      resizeObserver?.disconnect();
    };
  }, [shouldVirtualize]);

  const { visibleItems, offsetY, totalHeight } = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        visibleItems: items.map((item, idx) => ({ item, index: idx })),
        offsetY: 0,
        totalHeight: "auto",
      };
    }

    const total = items.length * itemHeight;
    const startIndex = Math.max(
      0,
      Math.floor(scrollTop / itemHeight) - overscan,
    );
    const visibleCount = Math.ceil(viewportHeight / itemHeight) + 2 * overscan;
    const endIndex = Math.min(items.length - 1, startIndex + visibleCount);

    const slice: { item: T; index: number }[] = [];
    for (let i = startIndex; i <= endIndex; i++) {
      const item = items[i];
      if (item !== undefined) {
        slice.push({ item, index: i });
      }
    }

    return {
      visibleItems: slice,
      offsetY: startIndex * itemHeight,
      totalHeight: total,
    };
  }, [
    items,
    itemHeight,
    scrollTop,
    viewportHeight,
    overscan,
    shouldVirtualize,
  ]);

  if (!shouldVirtualize) {
    return (
      <div className={`w-full ${className}`} role="feed" aria-label={ariaLabel}>
        {items.map((item, index) => (
          <React.Fragment key={keyExtractor(item, index)}>
            {renderItem(item, index)}
          </React.Fragment>
        ))}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        height: containerHeight,
        overflowY: "auto",
        position: "relative",
        scrollbarGutter: "stable",
      }}
      className={`w-full scroll-smooth ${className}`}
      role="feed"
      aria-label={ariaLabel}
      tabIndex={0}
    >
      <div style={{ height: totalHeight, position: "relative", width: "100%" }}>
        <div
          style={{
            transform: `translateY(${offsetY}px)`,
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
          }}
        >
          {visibleItems.map(({ item, index }) => (
            <React.Fragment key={keyExtractor(item, index)}>
              {renderItem(item, index)}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
