/* SAHIL 2.0 – Habit Tracker Application Logic */

(() => {
  'use strict';

  const STORAGE_KEY = 'sahil_2_0_habit_tracker_v1';

  const DEFAULT_HABITS = [
    { id: 'habit-college-study', name: 'College study' },
    { id: 'habit-c-programming', name: 'C programming' },
    { id: 'habit-exercise', name: 'Exercise' },
    { id: 'habit-sleep-11pm', name: 'Sleep before 11 PM' },
    { id: 'habit-future-skill', name: 'Future skill learning' },
    { id: 'habit-daily-planning', name: 'Daily planning' }
  ];

  // ---------- Date Utilities (Local Timezone Safe) ----------

  function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function fromDateKey(dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function getTodayKey() {
    return toDateKey(new Date());
  }

  function addDays(dateKey, offset) {
    const d = fromDateKey(dateKey);
    d.setDate(d.getDate() + offset);
    return toDateKey(d);
  }

  function formatReadableDate(dateKey) {
    const d = fromDateKey(dateKey);
    return d.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function formatShortWeekday(dateKey) {
    const d = fromDateKey(dateKey);
    return d.toLocaleDateString(undefined, { weekday: 'short' });
  }

  function getLastNDays(n, endDateKey = getTodayKey()) {
    const days = [];
    for (let i = n - 1; i >= 0; i -= 1) {
      days.push(addDays(endDateKey, -i));
    }
    return days;
  }

  // ---------- State Management ----------

  function createDefaultState() {
    return {
      habits: DEFAULT_HABITS.map((h) => ({
        id: h.id,
        name: h.name,
        createdAt: getTodayKey()
      })),
      completions: {}, // { 'YYYY-MM-DD': { [habitId]: true } }
      reflections: {}, // { 'YYYY-MM-DD': 'note text' }
      bestStreak: 0
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return createDefaultState();
      }
      const parsed = JSON.parse(raw);
      const base = createDefaultState();

      return {
        habits: Array.isArray(parsed.habits) && parsed.habits.length > 0
          ? parsed.habits.filter((h) => h && typeof h.id === 'string' && typeof h.name === 'string')
          : base.habits,
        completions: parsed.completions && typeof parsed.completions === 'object'
          ? parsed.completions
          : {},
        reflections: parsed.reflections && typeof parsed.reflections === 'object'
          ? parsed.reflections
          : {},
        bestStreak: Number.isFinite(parsed.bestStreak) ? parsed.bestStreak : 0
      };
    } catch (error) {
      console.error('Failed to load habit tracker data from localStorage:', error);
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error('Failed to save habit tracker data to localStorage:', error);
    }
  }

  let state = loadState();
  let selectedDate = getTodayKey();
  let editingHabitId = null;
  let deferredInstallPrompt = null;
  let reflectionSaveTimer = null;

  // ---------- Metrics & Calculations ----------

  function getDayCompletionInfo(dateKey) {
    const total = state.habits.length;
    if (total === 0) {
      return { completed: 0, total: 0, percent: 0 };
    }
    const dayRecord = state.completions[dateKey] || {};
    let completed = 0;
    for (const habit of state.habits) {
      if (dayRecord[habit.id]) {
        completed += 1;
      }
    }
    const percent = Math.round((completed / total) * 100);
    return { completed, total, percent };
  }

  function isDayFullyCompleted(dateKey) {
    const info = getDayCompletionInfo(dateKey);
    return info.total > 0 && info.completed === info.total;
  }

  function calculateStreaks() {
    const today = getTodayKey();

    // Current streak: consecutive 100% days ending today, or ending yesterday if today is still in progress
    let currentStreak = 0;
    let cursor = isDayFullyCompleted(today) ? today : addDays(today, -1);

    while (isDayFullyCompleted(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }

    // Best streak: scan all recorded dates in chronological order
    const recordedDates = Object.keys(state.completions).sort();
    let bestComputed = currentStreak;
    let running = 0;
    let prevDate = null;

    for (const dateKey of recordedDates) {
      if (!isDayFullyCompleted(dateKey)) {
        running = 0;
        prevDate = null;
        continue;
      }

      if (prevDate && addDays(prevDate, 1) === dateKey) {
        running += 1;
      } else {
        running = 1;
      }

      if (running > bestComputed) {
        bestComputed = running;
      }
      prevDate = dateKey;
    }

    const bestStreak = Math.max(state.bestStreak || 0, bestComputed);
    if (bestStreak !== state.bestStreak) {
      state.bestStreak = bestStreak;
      saveState();
    }

    return { currentStreak, bestStreak };
  }

  function calculateWeeklyStats() {
    const last7Days = getLastNDays(7, getTodayKey());
    const dailyBreakdown = last7Days.map((dateKey) => {
      const info = getDayCompletionInfo(dateKey);
      return {
        dateKey,
        label: formatShortWeekday(dateKey),
        ...info
      };
    });

    const totalPercentSum = dailyBreakdown.reduce((sum, day) => sum + day.percent, 0);
    const averagePercent = dailyBreakdown.length > 0
      ? Math.round(totalPercentSum / dailyBreakdown.length)
      : 0;

    const totalCompleted = dailyBreakdown.reduce((sum, day) => sum + day.completed, 0);
    const totalPossible = dailyBreakdown.reduce((sum, day) => sum + day.total, 0);
    const perfectDays = dailyBreakdown.filter((day) => day.total > 0 && day.completed === day.total).length;

    return {
      dailyBreakdown,
      averagePercent,
      totalCompleted,
      totalPossible,
      perfectDays
    };
  }

  // ---------- DOM Lookup Helpers ----------

  function getEl(...ids) {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) return el;
    }
    return null;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // ---------- Rendering ----------

  function renderDateHeader() {
    const dateEl = getEl('selectedDate', 'currentDate', 'dateDisplay', 'todayDate');
    if (dateEl) {
      const isToday = selectedDate === getTodayKey();
      dateEl.textContent = isToday
        ? `Today • ${formatReadableDate(selectedDate)}`
        : formatReadableDate(selectedDate);
    }

    const datePicker = getEl('datePicker', 'dateInput');
    if (datePicker && datePicker.value !== selectedDate) {
      datePicker.value = selectedDate;
    }

    const todayBtn = getEl('todayBtn', 'goTodayBtn');
    if (todayBtn) {
      todayBtn.disabled = selectedDate === getTodayKey();
    }
  }

  function renderSummaryStats() {
    const dayInfo = getDayCompletionInfo(selectedDate);
    const { currentStreak, bestStreak } = calculateStreaks();

    const percentEl = getEl('completionPercentage', 'dailyPercentage', 'completionPercent', 'todayPercent');
    if (percentEl) {
      percentEl.textContent = `${dayInfo.percent}%`;
    }

    const countEl = getEl('completionCount', 'completedCount', 'dailyCount');
    if (countEl) {
      countEl.textContent = `${dayInfo.completed} / ${dayInfo.total}`;
    }

    const progressFill = getEl('progressBarFill', 'dailyProgressBar', 'progressFill');
    if (progressFill) {
      progressFill.style.width = `${dayInfo.percent}%`;
      progressFill.setAttribute('aria-valuenow', String(dayInfo.percent));
    }

    const currentStreakEl = getEl('currentStreak', 'streakCount');
    if (currentStreakEl) {
      currentStreakEl.textContent = `${currentStreak} ${currentStreak === 1 ? 'day' : 'days'}`;
    }

    const bestStreakEl = getEl('bestStreak', 'longestStreak');
    if (bestStreakEl) {
      bestStreakEl.textContent = `${bestStreak} ${bestStreak === 1 ? 'day' : 'days'}`;
    }
  }

  function renderHabits() {
    const listEl = getEl('habitList', 'habitsList', 'habitsContainer');
    if (!listEl) return;

    const dayRecord = state.completions[selectedDate] || {};
    listEl.innerHTML = '';

    if (state.habits.length === 0) {
      const emptyItem = document.createElement('li');
      emptyItem.className = 'habit-empty';
      emptyItem.textContent = 'No habits yet. Add your first habit below.';
      listEl.appendChild(emptyItem);
      return;
    }

    state.habits.forEach((habit) => {
      const isChecked = Boolean(dayRecord[habit.id]);
      const li = document.createElement('li');
      li.className = `habit-item${isChecked ? ' completed' : ''}`;
      li.dataset.habitId = habit.id;

      if (editingHabitId === habit.id) {
        const editForm = document.createElement('form');
        editForm.className = 'habit-edit-form';
        editForm.innerHTML = `
          <input
            type="text"
            class="habit-edit-input"
            value="${escapeHtml(habit.name)}"
            aria-label="Edit habit name"
            maxlength="80"
            required
          />
          <div class="habit-actions">
            <button type="submit" class="btn-save-habit">Save</button>
            <button type="button" class="btn-cancel-habit">Cancel</button>
          </div>
        `;

        const input = editForm.querySelector('.habit-edit-input');
        editForm.addEventListener('submit', (e) => {
          e.preventDefault();
          updateHabitName(habit.id, input.value);
        });

        editForm.querySelector('.btn-cancel-habit').addEventListener('click', () => {
          editingHabitId = null;
          renderHabits();
        });

        li.appendChild(editForm);
        listEl.appendChild(li);

        setTimeout(() => {
          input.focus();
          input.select();
        }, 0);
        return;
      }

      const label = document.createElement('label');
      label.className = 'habit-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'habit-checkbox';
      checkbox.checked = isChecked;
      checkbox.setAttribute('aria-label', `Mark ${habit.name} as ${isChecked ? 'incomplete' : 'complete'}`);
      checkbox.addEventListener('change', () => {
        toggleHabit(habit.id, checkbox.checked);
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'habit-name';
      nameSpan.textContent = habit.name;

      label.appendChild(checkbox);
      label.appendChild(nameSpan);

      const actions = document.createElement('div');
      actions.className = 'habit-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-edit-habit';
      editBtn.textContent = 'Edit';
      editBtn.setAttribute('aria-label', `Edit ${habit.name}`);
      editBtn.addEventListener('click', () => {
        editingHabitId = habit.id;
        renderHabits();
      });

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn-delete-habit';
      deleteBtn.textContent = 'Delete';
      deleteBtn.setAttribute('aria-label', `Delete ${habit.name}`);
      deleteBtn.addEventListener('click', () => {
        deleteHabit(habit.id);
      });

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(label);
      li.appendChild(actions);
      listEl.appendChild(li);
    });
  }

  function renderCalendar() {
    const calendarEl = getEl('calendarGrid', 'calendar30Days', 'thirtyDayCalendar', 'calendar');
    if (!calendarEl) return;

    const today = getTodayKey();
    const days = getLastNDays(30, today);
    calendarEl.innerHTML = '';

    days.forEach((dateKey) => {
      const info = getDayCompletionInfo(dateKey);
      const dateObj = fromDateKey(dateKey);
      const dayNumber = dateObj.getDate();

      let levelClass = 'level-0';
      if (info.percent === 100) {
        levelClass = 'level-3';
      } else if (info.percent >= 50) {
        levelClass = 'level-2';
      } else if (info.percent > 0) {
        levelClass = 'level-1';
      }

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `calendar-day ${levelClass}`;
      if (dateKey === today) cell.classList.add('is-today');
      if (dateKey === selectedDate) cell.classList.add('is-selected');

      cell.dataset.date = dateKey;
      cell.title = `${formatReadableDate(dateKey)}: ${info.completed}/${info.total} (${info.percent}%)`;
      cell.setAttribute(
        'aria-label',
        `${formatReadableDate(dateKey)}, ${info.percent}% completed`
      );
      cell.setAttribute('aria-pressed', String(dateKey === selectedDate));

      cell.innerHTML = `
        <span class="calendar-day-num">${dayNumber}</span>
        <span class="calendar-day-pct">${info.percent}%</span>
      `;

      cell.addEventListener('click', () => {
        selectedDate = dateKey;
        editingHabitId = null;
        renderAll();
      });

      calendarEl.appendChild(cell);
    });
  }

  function renderWeeklyStats() {
    const stats = calculateWeeklyStats();

    const avgEl = getEl('weeklyAverage', 'weeklyAvgPercent', 'weeklyProgressPercent');
    if (avgEl) {
      avgEl.textContent = `${stats.averagePercent}%`;
    }

    const completedEl = getEl('weeklyCompleted', 'weeklyTotalCompleted');
    if (completedEl) {
      completedEl.textContent = `${stats.totalCompleted} / ${stats.totalPossible}`;
    }

    const perfectEl = getEl('weeklyPerfectDays', 'perfectDaysCount');
    if (perfectEl) {
      perfectEl.textContent = `${stats.perfectDays} / 7`;
    }

    const weeklyContainer = getEl('weeklyStats', 'weeklyChart', 'weeklyBars', 'weeklyProgress');
    if (!weeklyContainer) return;

    weeklyContainer.innerHTML = '';

    stats.dailyBreakdown.forEach((day) => {
      const item = document.createElement('div');
      item.className = `weekly-day${day.dateKey === selectedDate ? ' is-selected' : ''}`;
      item.title = `${formatReadableDate(day.dateKey)}: ${day.completed}/${day.total} (${day.percent}%)`;

      item.innerHTML = `
        <div class="weekly-bar-track">
          <div class="weekly-bar-fill" style="height: ${day.percent}%"></div>
        </div>
        <span class="weekly-day-percent">${day.percent}%</span>
        <span class="weekly-day-label">${day.label}</span>
      `;

      item.addEventListener('click', () => {
        selectedDate = day.dateKey;
        editingHabitId = null;
        renderAll();
      });

      weeklyContainer.appendChild(item);
    });
  }

  function renderReflection() {
    const textarea = getEl('reflectionInput', 'dailyReflection', 'reflectionNote', 'notesInput');
    if (textarea) {
      const savedNote = state.reflections[selectedDate] || '';
      if (textarea.value !== savedNote) {
        textarea.value = savedNote;
      }
    }

    const statusEl = getEl('reflectionStatus', 'noteStatus');
    if (statusEl) {
      statusEl.textContent = state.reflections[selectedDate] ? 'Saved' : '';
    }
  }

  function renderAll() {
    renderDateHeader();
    renderSummaryStats();
    renderHabits();
    renderCalendar();
    renderWeeklyStats();
    renderReflection();
  }

  // ---------- Habit & Reflection Actions ----------

  function toggleHabit(habitId, completed) {
    if (!state.completions[selectedDate]) {
      state.completions[selectedDate] = {};
    }

    if (completed) {
      state.completions[selectedDate][habitId] = true;
    } else {
      delete state.completions[selectedDate][habitId];
      if (Object.keys(state.completions[selectedDate]).length === 0) {
        delete state.completions[selectedDate];
      }
    }

    saveState();
    renderSummaryStats();
    renderHabits();
    renderCalendar();
    renderWeeklyStats();
  }

  function addHabit(rawName) {
    const name = rawName.trim();
    if (!name) return false;

    const duplicate = state.habits.some(
      (h) => h.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      showStatusMessage('That habit already exists.');
      return false;
    }

    const newHabit = {
      id: `habit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      createdAt: getTodayKey()
    };

    state.habits.push(newHabit);
    saveState();
    renderAll();
    showStatusMessage(`Added "${name}".`);
    return true;
  }

  function updateHabitName(habitId, rawName) {
    const name = rawName.trim();
    if (!name) return;

    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;

    const duplicate = state.habits.some(
      (h) => h.id !== habitId && h.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      showStatusMessage('Another habit already has that name.');
      return;
    }

    habit.name = name;
    editingHabitId = null;
    saveState();
    renderAll();
    showStatusMessage('Habit updated.');
  }

  function deleteHabit(habitId) {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;

    const confirmed = window.confirm(`Delete habit "${habit.name}"?`);
    if (!confirmed) return;

    state.habits = state.habits.filter((h) => h.id !== habitId);

    // Clean up completions for the deleted habit
    Object.keys(state.completions).forEach((dateKey) => {
      if (state.completions[dateKey] && state.completions[dateKey][habitId]) {
        delete state.completions[dateKey][habitId];
        if (Object.keys(state.completions[dateKey]).length === 0) {
          delete state.completions[dateKey];
        }
      }
    });

    if (editingHabitId === habitId) {
      editingHabitId = null;
    }

    saveState();
    renderAll();
    showStatusMessage(`Deleted "${habit.name}".`);
  }

  function saveReflection(text) {
    const trimmed = text.trim();
    if (trimmed) {
      state.reflections[selectedDate] = text;
    } else {
      delete state.reflections[selectedDate];
    }
    saveState();

    const statusEl = getEl('reflectionStatus', 'noteStatus');
    if (statusEl) {
      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });
      statusEl.textContent = trimmed ? `Saved at ${timeStr}` : 'Cleared';
    }
  }

  function exportProgressAsJson() {
    const { currentStreak, bestStreak } = calculateStreaks();
    const payload = {
      app: 'SAHIL 2.0 – Habit Tracker',
      version: 1,
      exportedAt: new Date().toISOString(),
      summary: {
        currentStreak,
        bestStreak,
        totalHabits: state.habits.length
      },
      data: state
    };

    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `sahil-2.0-habit-progress-${getTodayKey()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showStatusMessage('Progress exported as JSON.');
  }

  function showStatusMessage(message) {
    const toastEl = getEl('statusMessage', 'toast', 'appStatus');
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    clearTimeout(showStatusMessage._timer);
    showStatusMessage._timer = setTimeout(() => {
      toastEl.classList.remove('visible');
    }, 2500);
  }

  // ---------- Event Binding ----------

  function bindEvents() {
    // Add habit form or button
    const addForm = getEl('addHabitForm', 'habitForm');
    const habitInput = getEl('newHabitInput', 'habitInput', 'addHabitInput');
    const addBtn = getEl('addHabitBtn', 'saveNewHabitBtn');

    if (addForm && habitInput) {
      addForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (addHabit(habitInput.value)) {
          habitInput.value = '';
        }
      });
    } else if (addBtn && habitInput) {
      addBtn.addEventListener('click', () => {
        if (addHabit(habitInput.value)) {
          habitInput.value = '';
        }
      });
      habitInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (addHabit(habitInput.value)) {
            habitInput.value = '';
          }
        }
      });
    }

    // Date navigation
    const prevDayBtn = getEl('prevDayBtn', 'previousDayBtn');
    if (prevDayBtn) {
      prevDayBtn.addEventListener('click', () => {
        selectedDate = addDays(selectedDate, -1);
        editingHabitId = null;
        renderAll();
      });
    }

    const nextDayBtn = getEl('nextDayBtn');
    if (nextDayBtn) {
      nextDayBtn.addEventListener('click', () => {
        const next = addDays(selectedDate, 1);
        if (next <= getTodayKey()) {
          selectedDate = next;
          editingHabitId = null;
          renderAll();
        }
      });
    }

    const todayBtn = getEl('todayBtn', 'goTodayBtn');
    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        selectedDate = getTodayKey();
        editingHabitId = null;
        renderAll();
      });
    }

    const datePicker = getEl('datePicker', 'dateInput');
    if (datePicker) {
      datePicker.max = getTodayKey();
      datePicker.addEventListener('change', (e) => {
        if (e.target.value) {
          selectedDate = e.target.value;
          editingHabitId = null;
          renderAll();
        }
      });
    }

    // Daily reflection notes (auto-save + manual save button)
    const reflectionInput = getEl('reflectionInput', 'dailyReflection', 'reflectionNote', 'notesInput');
    if (reflectionInput) {
      reflectionInput.addEventListener('input', () => {
        clearTimeout(reflectionSaveTimer);
        reflectionSaveTimer = setTimeout(() => {
          saveReflection(reflectionInput.value);
        }, 400);
      });
    }

    const saveReflectionBtn = getEl('saveReflectionBtn', 'saveNoteBtn');
    if (saveReflectionBtn && reflectionInput) {
      saveReflectionBtn.addEventListener('click', () => {
        clearTimeout(reflectionSaveTimer);
        saveReflection(reflectionInput.value);
        showStatusMessage('Reflection saved.');
      });
    }

    // Export JSON button
    const exportBtn = getEl('exportJsonBtn', 'exportBtn', 'exportDataBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportProgressAsJson);
    }

    // PWA Install prompt handling (Android / Chromium)
    const installBtn = getEl('installBtn', 'installAppBtn', 'pwaInstallBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) {
        installBtn.hidden = false;
        installBtn.style.display = '';
      }
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        installBtn.hidden = true;
      });
    }

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBtn) installBtn.hidden = true;
      showStatusMessage('SAHIL 2.0 installed.');
    });

    // Offline / Online awareness
    const updateOnlineStatus = () => {
      const offlineBadge = getEl('offlineStatus', 'networkStatus');
      if (offlineBadge) {
        offlineBadge.textContent = navigator.onLine ? 'Online' : 'Offline';
        offlineBadge.classList.toggle('is-offline', !navigator.onLine);
      }
    };
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    updateOnlineStatus();
  }

  // ---------- Service Worker Registration ----------

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('./sw.js')
          .then((registration) => {
            registration.addEventListener('updatefound', () => {
              const newWorker = registration.installing;
              if (!newWorker) return;
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  newWorker.postMessage({ type: 'SKIP_WAITING' });
                }
              });
            });
          })
          .catch((error) => {
            console.error('Service worker registration failed:', error);
          });
      });
    }
  }

  // ---------- Initialization ----------

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    renderAll();
    registerServiceWorker();
  });
})();
