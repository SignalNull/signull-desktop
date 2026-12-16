// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 2: 3x3 desen ızgarası. React'e bağlı değil (kilit ekranı da kullanır).
// Fareyle sürüklenerek veya klavyeyle (Tab + Enter/Boşluk, ok tuşları) çizilir;
// her nokta bir düğme olduğu için ekran okuyucu seçimi duyurur.

export type PatternGrid = Readonly<{
  root: HTMLElement;
  value: () => ReadonlyArray<number>;
  reset: () => void;
}>;

export function createPatternGrid(
  label: string,
  onChange?: (value: ReadonlyArray<number>) => void
): PatternGrid {
  const root = document.createElement('div');
  root.className = 'ModsPattern';
  const grid = document.createElement('div');
  grid.className = 'ModsPattern__Grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', label);
  const status = document.createElement('p');
  status.className = 'ModsPattern__Status';
  status.setAttribute('aria-live', 'polite');

  let sequence: Array<number> = [];
  let dragging = false;

  const dots = Array.from({ length: 9 }, (_, index) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'ModsPattern__Dot';
    dot.setAttribute('aria-label', `Nokta ${index + 1}`);
    dot.setAttribute('aria-pressed', 'false');
    return dot;
  });

  const render = () => {
    for (const [index, dot] of dots.entries()) {
      const order = sequence.indexOf(index);
      dot.setAttribute('aria-pressed', String(order >= 0));
      dot.textContent = order >= 0 ? String(order + 1) : '';
    }
    status.textContent =
      sequence.length === 0 ? 'Desen boş' : `${sequence.length} nokta seçildi`;
    onChange?.(sequence);
  };

  const add = (index: number) => {
    if (!sequence.includes(index)) {
      sequence = [...sequence, index];
      render();
    }
  };

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => add(index));
    dot.addEventListener('pointerdown', event => {
      dragging = true;
      // Dokunmatik/kalemde varsayılan yakalamayı bırak ki diğer noktalar olay alsın.
      dot.releasePointerCapture?.(event.pointerId);
      add(index);
    });
    dot.addEventListener('pointerenter', () => {
      if (dragging) {
        add(index);
      }
    });
    dot.addEventListener('keydown', event => {
      const moves: Record<string, number> = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -3,
        ArrowDown: 3,
      };
      const move = moves[event.key];
      if (move != null) {
        event.preventDefault();
        dots[Math.min(8, Math.max(0, index + move))]?.focus();
      }
    });
    grid.append(dot);
  });
  const stop = () => {
    dragging = false;
  };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);

  root.append(grid, status);
  render();
  return {
    root,
    value: () => sequence,
    reset: () => {
      sequence = [];
      render();
    },
  };
}
