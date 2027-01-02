/**
 * MAMDOUH ABOAMMAR : PORTFOLIO ENGINE (Zero-Slop Architecture)
 * Renders curated repositories with real-time filtering, search, modal story view, and copy actions.
 */

(function () {
  'use strict';

  // State
  let allRepos = window.REPOS_DATA || [];
  let currentCategory = 'ALL';
  let currentVisibility = 'ALL'; // 'ALL', 'PUBLIC', 'PRIVATE', 'FORK'
  let currentSort = 'FEATURED'; // 'FEATURED', 'STARS', 'UPDATED', 'NAME'
  let searchQuery = '';

  // Elements (with defensive fallbacks)
  const featuredGrid = document.getElementById('featured-grid');
  const reposGrid = document.getElementById('repos-grid');
  const searchInput = document.getElementById('search-input');
  const searchClearBtn = document.getElementById('search-clear-btn');
  const sortSelect = document.getElementById('sort-select');
  const categoryPillsContainer = document.getElementById('category-pills');
  const segmentBtns = document.querySelectorAll('.segment-btn');
  const resultsCountEl = document.getElementById('results-count');
  const activeFiltersDesc = document.getElementById('active-filters-desc');
  const resetFiltersBtn = document.getElementById('reset-filters-btn');
  const toast = document.getElementById('toast-notice') || document.getElementById('toast');
  const toastMessage = document.getElementById('toast-message') || document.getElementById('toast-msg');

  // Hero CTAs & Quick Filters
  const heroCrownJewelsBtn = document.getElementById('hero-crown-jewels-btn');
  const heroCopyContactBtn = document.getElementById('hero-copy-contact-btn');
  const metricCards = document.querySelectorAll('.metric-card');

  // Modal elements (with defensive fallbacks)
  const repoModal = document.getElementById('repo-modal');
  const modalClose = document.getElementById('modal-close');
  const modalTitle = document.getElementById('modal-title');
  const modalCategory = document.getElementById('modal-category');
  const modalDesc = document.getElementById('modal-desc');
  const modalFact = document.getElementById('modal-fact');
  const modalWhy = document.getElementById('modal-why');
  const modalSnippets = document.getElementById('modal-snippets');
  const modalCloneCmd = document.getElementById('modal-clone-cmd') || document.getElementById('modal-clone');
  const modalCopyBtn = document.getElementById('modal-copy-btn');
  const modalGithubLink = document.getElementById('modal-github-link') || document.getElementById('modal-view-github');

  // Initialize App
  function init() {
    initTheme();
    renderFeaturedShowcase();
    renderCategoryPills();
    attachEventListeners();
    applyFiltersAndRender();
  }

  // Theme Manager (agency-ux-architect)
  function initTheme() {
    const storedTheme = localStorage.getItem('theme') || 'light';
    applyTheme(storedTheme);

    const toggle = document.querySelector('.theme-toggle');
    if (toggle) {
      toggle.addEventListener('click', (e) => {
        const option = e.target.closest('.theme-toggle-option');
        if (option) {
          const newTheme = option.dataset.theme;
          applyTheme(newTheme);
        }
      });
    }

    // System theme change listener
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      if (localStorage.getItem('theme') === 'system') {
        document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
      }
    });
  }

  function applyTheme(theme) {
    if (theme === 'system') {
      const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      localStorage.setItem('theme', 'system');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('theme', theme);
    }

    const options = document.querySelectorAll('.theme-toggle-option');
    options.forEach(opt => {
      const active = opt.dataset.theme === theme;
      opt.classList.toggle('active', active);
      opt.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  // Toast Notification
  function showToast(message) {
    if (!toast) return;
    if (toastMessage) toastMessage.textContent = message;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 2400);
  }

  // Copy helper
  window.copyToClipboard = function (text, label) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast(`Copied ${label || 'text'} to clipboard!`);
      }).catch(() => {
        fallbackCopy(text, label);
      });
    } else {
      fallbackCopy(text, label);
    }
  };

  function fallbackCopy(text, label) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      showToast(`Copied ${label || 'text'} to clipboard!`);
    } catch {
      alert(`Copy: ${text}`);
    }
    document.body.removeChild(textarea);
  }

  // Render Top Crown Jewels Showcase
  function renderFeaturedShowcase() {
    if (!featuredGrid) return;
    const featured = allRepos.filter(r => r.isFeatured && r.visibility === 'public').slice(0, 6);
    featuredGrid.innerHTML = featured.map(repo => {
      const cloneCmd = repo.visibility === 'public' ? `git clone ${repo.url}.git` : 'Public URL unverified';
      return `
        <article class="featured-card">
          <div class="card-top-row">
            <div class="card-title-group">
              <a href="${repo.url}" target="_blank" rel="noopener noreferrer" class="card-title">
                ${escapeHtml(repo.name)}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
              <span class="card-category-tag">${escapeHtml(repo.category)}</span>
            </div>
            <div class="card-badges">
              ${repo.language ? `<span class="pill lang">${escapeHtml(repo.language)}</span>` : ''}
              <span class="pill ${repo.visibility === 'public' ? 'public' : 'private'}">${repo.visibility === 'public' ? (repo.archived ? 'Archived' : 'Public') : 'Historical'}</span>
            </div>
          </div>

          <p class="card-desc">${escapeHtml(repo.description || 'System component and engineering engine.')}</p>

          <div class="card-fact-box">
            <span class="fact-title font-mono">Vibe Fact</span>
            ${escapeHtml(repo.funnyFact)}
          </div>

          <div class="card-footer-actions">
            <span class="pill fork">${repo.visibility === 'public' ? `${repo.stars} stars` : 'Historical'}</span>
            <div class="action-btn-group">
              <button class="btn-icon-text" aria-label="Copy clone command for ${escapeHtml(repo.name)}" onclick="window.copyToClipboard('${cloneCmd}', 'clone command')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                Clone
              </button>
              <button class="btn-icon-text primary" aria-label="Read story for ${escapeHtml(repo.name)}" onclick="window.openRepoModal('${escapeHtml(repo.name)}')">
                Read Story
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  // Render Dynamic Category Pills with counts
  function renderCategoryPills() {
    if (!categoryPillsContainer) return;

    const categoryCounts = {};
    allRepos.forEach(r => {
      categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
    });

    const categories = Object.keys(categoryCounts).sort();

    let pillsHtml = `
      <button class="cat-pill-btn ${currentCategory === 'ALL' ? 'active' : ''}" data-category="ALL">
        All Repos <span class="count">${allRepos.length}</span>
      </button>
      <button class="cat-pill-btn ${currentCategory === 'FEATURED' ? 'active' : ''}" data-category="FEATURED">
        Crown Jewels <span class="count">${allRepos.filter(r => r.isFeatured && r.visibility === 'public').length}</span>
      </button>
    `;

    categories.forEach(cat => {
      const isSelected = currentCategory === cat;
      pillsHtml += `
        <button class="cat-pill-btn ${isSelected ? 'active' : ''}" data-category="${escapeHtml(cat)}">
          ${escapeHtml(cat)} <span class="count">${categoryCounts[cat]}</span>
        </button>
      `;
    });

    categoryPillsContainer.innerHTML = pillsHtml;

    categoryPillsContainer.querySelectorAll('.cat-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        currentCategory = btn.getAttribute('data-category');
        categoryPillsContainer.querySelectorAll('.cat-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        applyFiltersAndRender();
      });
    });
  }

  // Filter and Sort Logic
  function getFilteredRepos() {
    return allRepos.filter(repo => {
      if (currentCategory === 'FEATURED' && !repo.isFeatured) return false;
      if (currentCategory !== 'ALL' && currentCategory !== 'FEATURED' && repo.category !== currentCategory) return false;

      if (currentVisibility === 'PUBLIC' && repo.visibility !== 'public') return false;
      if (currentVisibility === 'PRIVATE' && repo.visibility === 'public') return false;
      if (currentVisibility === 'FORK' && !repo.fork) return false;

      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = repo.name.toLowerCase().includes(query);
        const matchesDesc = (repo.description || '').toLowerCase().includes(query);
        const matchesCategory = (repo.category || '').toLowerCase().includes(query);
        const matchesLang = (repo.language || '').toLowerCase().includes(query);
        const matchesFact = (repo.funnyFact || '').toLowerCase().includes(query);
        const matchesWhy = (repo.whyCrafted || '').toLowerCase().includes(query);
        const matchesSnippets = (repo.snippetsHistory || '').toLowerCase().includes(query);

        if (!matchesName && !matchesDesc && !matchesCategory && !matchesLang && !matchesFact && !matchesWhy && !matchesSnippets) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      if (currentSort === 'FEATURED') {
        if (a.isFeatured && !b.isFeatured) return -1;
        if (!a.isFeatured && b.isFeatured) return 1;
        return (b.visibility==='public'?b.stars:0) - (a.visibility==='public'?a.stars:0);
      }
      if (currentSort === 'STARS') {
        return (b.visibility==='public'?b.stars:0) - (a.visibility==='public'?a.stars:0);
      }
      if (currentSort === 'UPDATED') {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
      if (currentSort === 'NAME') {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });
  }

  // Render Grid
  function applyFiltersAndRender() {
    const filtered = getFilteredRepos();

    if (resultsCountEl) {
      resultsCountEl.textContent = `${filtered.length} of ${allRepos.length} Repositories`;
    }

    if (activeFiltersDesc) {
      let desc = [];
      if (currentCategory !== 'ALL') desc.push(`Category: "${currentCategory}"`);
      if (currentVisibility !== 'ALL') desc.push(`Visibility: ${currentVisibility}`);
      if (searchQuery.trim()) desc.push(`Query: "${searchQuery}"`);
      activeFiltersDesc.textContent = desc.length > 0 ? desc.join(' · ') : 'Showing All Repositories';
    }

    if (!reposGrid) return;

    if (filtered.length === 0) {
      reposGrid.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">No matching repositories found</h3>
          <p class="empty-desc">Try loosening your search query or switching categories.</p>
          <button class="nav-btn primary" onclick="window.resetAllFilters()">Reset All Filters</button>
        </div>
      `;
      return;
    }

    reposGrid.innerHTML = filtered.map(repo => {
      const cloneCmd = repo.visibility === 'public' ? `git clone ${repo.url}.git` : 'Public URL unverified';
      const isFeatured = repo.isFeatured;
      const cardId = `accordion-${escapeId(repo.name)}`;

      return `
        <article class="repo-card ${isFeatured ? 'featured-border' : ''}">
          <div class="repo-card-header">
            <div>
              <a ${repo.visibility === 'public' ? `href="${repo.url}" target="_blank" rel="noopener noreferrer"` : 'aria-disabled="true"'} class="repo-name-link">
                ${isFeatured ? '<span class="pill-badge-flagship font-mono">[FLAGSHIP]</span> ' : ''}${escapeHtml(repo.name)}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
              <div class="card-category-tag">${escapeHtml(repo.category)}</div>
            </div>
            <div class="card-badges">
              ${repo.language ? `<span class="pill lang">${escapeHtml(repo.language)}</span>` : ''}
              <span class="pill ${repo.visibility === 'public' ? 'public' : 'private'}">${repo.visibility === 'public' ? (repo.archived ? 'Archived' : 'Public') : 'Historical'}</span>
            </div>
          </div>

          <p class="repo-desc">${escapeHtml(repo.description || 'No description supplied.')}</p>

          <div class="card-fact-box">
            <span class="fact-title font-mono">Vibe Fact</span>
            ${escapeHtml(repo.funnyFact)}
          </div>

          <div class="repo-accordion">
            <button class="accordion-toggle" aria-expanded="false" aria-controls="${cardId}" onclick="window.toggleAccordion('${cardId}', this)">
              <span>Why I Built This &amp; History</span>
              <span class="toggle-icon">+</span>
            </button>
            <div class="accordion-body" id="${cardId}" role="region" aria-label="Why I Built This & History for ${escapeHtml(repo.name)}">
              <div class="accordion-item-group">
                <span class="accordion-item-label font-mono">Why Crafted &amp; Problem Solved</span>
                <p>${escapeHtml(repo.whyCrafted)}</p>
              </div>
              <div class="accordion-item-group">
                <span class="accordion-item-label font-mono">Historical Context &amp; Snippets</span>
                <p>${escapeHtml(repo.snippetsHistory)}</p>
              </div>
            </div>
          </div>

          <div class="repo-card-actions">
            <span class="pill fork">${repo.visibility==='public' ? `${repo.stars} stars` : 'Historical'}</span>
            <div class="action-btn-group">
              <button class="btn-icon-text" aria-label="Copy git clone command for ${escapeHtml(repo.name)}" ${repo.visibility==='public'?'':'disabled'} onclick="window.copyToClipboard('${cloneCmd}', 'clone command')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                Clone
              </button>
              <button class="btn-icon-text" aria-label="View deep architectural details for ${escapeHtml(repo.name)}" onclick="window.openRepoModal('${escapeHtml(repo.name)}')">
                Details
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  // Toggle Accordion inline
  window.toggleAccordion = function (elementId, button) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const isOpen = el.classList.contains('open');
    if (isOpen) {
      el.classList.remove('open');
      button.classList.remove('open');
      button.setAttribute('aria-expanded', 'false');
      const icon = button.querySelector('.toggle-icon');
      if (icon) icon.textContent = '+';
    } else {
      el.classList.add('open');
      button.classList.add('open');
      button.setAttribute('aria-expanded', 'true');
      const icon = button.querySelector('.toggle-icon');
      if (icon) icon.textContent = '-';
    }
  };

  // Reset all filters
  window.resetAllFilters = function () {
    currentCategory = 'ALL';
    currentVisibility = 'ALL';
    currentSort = 'FEATURED';
    searchQuery = '';
    if (searchInput) searchInput.value = '';
    if (searchClearBtn) searchClearBtn.style.display = 'none';
    if (sortSelect) sortSelect.value = 'FEATURED';

    segmentBtns.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-vis') === 'ALL');
      btn.setAttribute('aria-selected', btn.getAttribute('data-vis') === 'ALL' ? 'true' : 'false');
    });

    if (categoryPillsContainer) {
      categoryPillsContainer.querySelectorAll('.cat-pill-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-category') === 'ALL');
      });
    }

    applyFiltersAndRender();
  };

  // Modal handlers
  window.openRepoModal = function (repoName) {
    const repo = allRepos.find(r => r.name === repoName);
    if (!repo || !repoModal) return;

    if (modalTitle) modalTitle.textContent = repo.name;
    if (modalCategory) modalCategory.textContent = `${repo.category} · ${repo.language || 'Codebase'} · ${repo.visibility === 'public' ? (repo.archived ? 'Public · archived' : 'Verified public') : 'Historical · public access unverified'}`;
    if (modalDesc) modalDesc.textContent = repo.description || 'No description provided.';
    if (modalFact) modalFact.textContent = repo.funnyFact || 'N/A';
    if (modalWhy) modalWhy.textContent = repo.whyCrafted || 'N/A';
    if (modalSnippets) modalSnippets.textContent = repo.snippetsHistory || 'N/A';
    if (modalCloneCmd) modalCloneCmd.textContent = repo.visibility === 'public' ? `git clone ${repo.url}.git` : 'Public URL unverified';
    if (modalGithubLink) {
      modalGithubLink.hidden = repo.visibility !== 'public';
      if (repo.visibility === 'public') modalGithubLink.href = repo.url;
      else modalGithubLink.removeAttribute('href');
    }

    repoModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  };

  function closeModal() {
    if (!repoModal) return;
    repoModal.classList.remove('open');
    document.body.style.overflow = '';
  }

  // Attach Event Listeners
  function attachEventListeners() {
    // Search input
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchClearBtn) {
          searchClearBtn.style.display = searchQuery.trim() ? 'block' : 'none';
        }
        applyFiltersAndRender();
      });
    }

    // Search clear button
    if (searchClearBtn) {
      searchClearBtn.addEventListener('click', () => {
        if (searchInput) {
          searchInput.value = '';
          searchQuery = '';
          searchClearBtn.style.display = 'none';
          searchInput.focus();
          applyFiltersAndRender();
        }
      });
    }

    // Keyboard shortcut '/' to search
    window.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== searchInput) {
        e.preventDefault();
        searchInput.focus();
      }
      if (e.key === 'Escape') {
        closeModal();
      }
    });

    // Sort select
    if (sortSelect) {
      sortSelect.addEventListener('change', (e) => {
        currentSort = e.target.value;
        applyFiltersAndRender();
      });
    }

    // Segmented Visibility buttons
    segmentBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        segmentBtns.forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        currentVisibility = btn.getAttribute('data-vis');
        applyFiltersAndRender();
      });
    });

    // Reset button
    if (resetFiltersBtn) {
      resetFiltersBtn.addEventListener('click', window.resetAllFilters);
    }

    // Hero Quick Action Buttons
    if (heroCrownJewelsBtn) {
      heroCrownJewelsBtn.addEventListener('click', () => {
        const featuredSection = document.getElementById('featured-grid');
        if (featuredSection) {
          featuredSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    if (heroCopyContactBtn) {
      heroCopyContactBtn.addEventListener('click', () => {
        const url = window.location.href;
        window.copyToClipboard(url, 'portfolio link');
      });
    }

    // Interactive Metric Cards
    metricCards.forEach(card => {
      card.addEventListener('click', () => {
        const filterType = card.getAttribute('data-metric-filter');
        if (!filterType) return;

        if (filterType === 'ALL') {
          window.resetAllFilters();
          const explorer = document.getElementById('explorer');
          if (explorer) explorer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (filterType === 'FEATURED') {
          const featuredSection = document.getElementById('featured-grid');
          if (featuredSection) featuredSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (filterType === 'PUBLIC') {
          currentVisibility = 'PUBLIC';
          segmentBtns.forEach(b => {
            const isMatch = b.getAttribute('data-vis') === 'PUBLIC';
            b.classList.toggle('active', isMatch);
            b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
          });
          applyFiltersAndRender();
          const explorer = document.getElementById('explorer');
          if (explorer) explorer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (filterType === 'PRIVATE') {
          currentVisibility = 'PRIVATE';
          segmentBtns.forEach(b => {
            const isMatch = b.getAttribute('data-vis') === 'PRIVATE';
            b.classList.toggle('active', isMatch);
            b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
          });
          applyFiltersAndRender();
          const explorer = document.getElementById('explorer');
          if (explorer) explorer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (filterType === 'DOMAINS') {
          const catPills = document.getElementById('category-pills');
          if (catPills) catPills.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (filterType === 'UPDATED') {
          currentSort = 'UPDATED';
          if (sortSelect) sortSelect.value = 'UPDATED';
          applyFiltersAndRender();
          const explorer = document.getElementById('explorer');
          if (explorer) explorer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    // Modal Copy Clone button
    if (modalCopyBtn) {
      modalCopyBtn.addEventListener('click', () => {
        if (modalCloneCmd && modalCloneCmd.textContent.trim().startsWith('git clone ')) {
          window.copyToClipboard(modalCloneCmd.textContent.trim(), 'clone command');
        }
      });
    }

    // Modal close
    if (modalClose) modalClose.addEventListener('click', closeModal);
    if (repoModal) {
      repoModal.addEventListener('click', (e) => {
        if (e.target === repoModal) closeModal();
      });
    }
  }

  // Utility helpers
  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeId(str) {
    return String(str).replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  // Start on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
