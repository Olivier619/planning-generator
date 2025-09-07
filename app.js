// ============================================================================
// ARCHITECTURE MODULAIRE - PLANNING GENERATOR (VERSION AMÉLIORÉE - AVEC EXPORTS MATRICIELS)
// ============================================================================

class StateManager {
    constructor() {
        this.defaultState = {
            config: {
                participants: 6,
                weeks: 26,
                participantsPerWeek: 4,
                maxConsecutive: 2,
                maxCoPresence: {},
                startDate: '2024-01-04',
                autoBalance: true,
                trueRandomization: true
            },
            participantNames: [
                "Alice Martin", "Bob Dupont", "Claire Durand", 
                "David Moreau", "Emma Leroy", "Fabien Simon",
                "Gabrielle Petit", "Henri Lambert", "Isabelle Roux",
                "Julien Bernard", "Karine Dubois", "Lucas Girard"
            ],
            absences: {},
            planning: [],
            statistics: {},
            history: [],
            ui: {
                currentStep: 1,
                darkMode: 'auto',
                sidebarOpen: false
            }
        };
        
        this.state = this.loadState();
        this.listeners = [];
        this.autoSaveEnabled = true;
        this.saveTimeout = null;
    }
    
    loadState() {
        try {
            const saved = localStorage.getItem('planningGeneratorState');
            const savedNames = localStorage.getItem('planningGenerator_participantNames');
            
            let state = { ...this.defaultState };
            
            if (saved) {
                const parsed = JSON.parse(saved);
                state = { ...state, ...parsed };
            }
            
            // Charger les noms spécifiquement
            if (savedNames) {
                const parsedNames = JSON.parse(savedNames);
                state.participantNames = parsedNames;
            }
            
            // S'assurer qu'on a assez de noms
            this.ensureEnoughNames(state);
            
            return state;
        } catch (error) {
            console.warn('Erreur lors du chargement de l\'état:', error);
            const state = { ...this.defaultState };
            this.ensureEnoughNames(state);
            return state;
        }
    }
    
    ensureEnoughNames(state) {
        const needed = Math.max(state.config.participants, 12);
        while (state.participantNames.length < needed) {
            state.participantNames.push(`Participant ${state.participantNames.length + 1}`);
        }
    }
    
    saveState() {
        if (!this.autoSaveEnabled) return;
        
        // Debounce pour éviter trop de sauvegardes
        if (this.saveTimeout) {
            clearTimeout(this.saveTimeout);
        }
        
        this.saveTimeout = setTimeout(() => {
            try {
                localStorage.setItem('planningGeneratorState', JSON.stringify(this.state));
                localStorage.setItem('planningGenerator_participantNames', JSON.stringify(this.state.participantNames));
                this.updateSaveIndicator();
            } catch (error) {
                console.error('Erreur lors de la sauvegarde:', error);
            }
        }, 300);
    }
    
    updateSaveIndicator() {
        const saveBtn = document.getElementById('saveState');
        if (saveBtn) {
            const saveText = saveBtn.querySelector('.save-text');
            if (saveText) {
                saveText.textContent = 'Sauvegardé';
                saveBtn.classList.add('status--success');
                setTimeout(() => {
                    saveBtn.classList.remove('status--success');
                }, 2000);
            }
        }
        
        // Indicateur pour les noms
        const namesSaveIndicator = document.getElementById('namesSaveIndicator');
        if (namesSaveIndicator) {
            namesSaveIndicator.classList.remove('hidden');
            setTimeout(() => {
                namesSaveIndicator.classList.add('hidden');
            }, 3000);
        }
    }
    
    getState() {
        return this.state;
    }
    
    setState(updates) {
        this.state = { ...this.state, ...updates };
        this.saveState();
        this.notifyListeners();
    }
    
    updateConfig(configUpdates) {
        this.state.config = { ...this.state.config, ...configUpdates };
        
        // Si le nombre de participants change, ajuster les noms
        if (configUpdates.participants !== undefined) {
            this.ensureEnoughNames(this.state);
        }
        
        this.saveState();
        this.notifyListeners();
    }
    
    updateParticipantNames(names) {
        this.state.participantNames = [...names];
        this.saveState();
        this.notifyListeners();
    }
    
    updateParticipantName(index, name) {
        const newNames = [...this.state.participantNames];
        newNames[index] = name;
        this.updateParticipantNames(newNames);
    }
    
    getParticipantName(index) {
        return this.state.participantNames[index] || `Participant ${index + 1}`;
    }
    
    updateUI(uiUpdates) {
        this.state.ui = { ...this.state.ui, ...uiUpdates };
        this.saveState();
        this.notifyListeners();
    }
    
    subscribe(listener) {
        this.listeners.push(listener);
        return () => {
            this.listeners = this.listeners.filter(l => l !== listener);
        };
    }
    
    notifyListeners() {
        this.listeners.forEach(listener => {
            try {
                listener(this.state);
            } catch (error) {
                console.error('Erreur dans un listener:', error);
            }
        });
    }
    
    reset() {
        this.state = { ...this.defaultState };
        this.ensureEnoughNames(this.state);
        this.saveState();
        this.notifyListeners();
    }
}

class PlanningGenerator {
    constructor(stateManager) {
        this.stateManager = stateManager;
        this.isGenerating = false;
        this.shouldStop = false;
    }
    
    // Fonction pour mélanger un tableau (Fisher-Yates shuffle)
    shuffleArray(array) {
        const shuffled = [...array];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }
    
    async generate(progressCallback) {
        const state = this.stateManager.getState();
        const { config, absences } = state;
        
        this.isGenerating = true;
        this.shouldStop = false;
        
        try {
            progressCallback?.('Initialisation...', 0);
            await this.delay(300);
            
            // Initialiser les participants
            const participants = Array.from({ length: config.participants }, (_, i) => i);
            const weeks = Array.from({ length: config.weeks }, (_, i) => i + 1);
            
            progressCallback?.('Analyse des contraintes...', 10);
            await this.delay(200);
            
            // Créer une structure pour le planning
            const planning = [];
            const participantStats = {};
            
            // Initialiser les statistiques
            participants.forEach(p => {
                participantStats[p] = {
                    weekCount: 0,
                    consecutiveWeeks: 0,
                    maxConsecutive: 0,
                    coPresence: {},
                    lastWeek: -1
                };
                participants.forEach(p2 => {
                    if (p !== p2) {
                        participantStats[p].coPresence[p2] = 0;
                    }
                });
            });
            
            progressCallback?.('Génération aléatoire du planning...', 20);
            
            // Algorithme amélioré avec vraie randomisation
            for (let week = 1; week <= config.weeks; week++) {
                if (this.shouldStop) break;
                
                const progress = 20 + (week / config.weeks) * 70;
                progressCallback?.(`Semaine ${week} - Tirage aléatoire...`, progress);
                await this.delay(30);
                
                const availableParticipants = this.getAvailableParticipants(week, participants, absences);
                const selectedParticipants = this.selectRandomParticipants(
                    availableParticipants,
                    config.participantsPerWeek,
                    participantStats,
                    config,
                    week
                );
                
                if (selectedParticipants.length >= config.participantsPerWeek) {
                    planning.push({
                        week: week,
                        participants: selectedParticipants,
                        date: this.getWeekDate(week, config.startDate)
                    });
                    
                    // Mettre à jour les statistiques
                    this.updateStats(selectedParticipants, participantStats, week);
                } else {
                    console.warn(`Semaine ${week}: Seulement ${selectedParticipants.length} participants disponibles`);
                    // Continuer même si pas assez de participants
                    if (selectedParticipants.length > 0) {
                        planning.push({
                            week: week,
                            participants: selectedParticipants,
                            date: this.getWeekDate(week, config.startDate)
                        });
                        this.updateStats(selectedParticipants, participantStats, week);
                    }
                }
            }
            
            if (planning.length > 0 && !this.shouldStop) {
                progressCallback?.('Calcul des statistiques...', 95);
                await this.delay(200);
                
                const statistics = this.calculateStatistics(planning, participants, config);
                
                this.stateManager.setState({
                    planning: planning,
                    statistics: statistics
                });
                
                progressCallback?.('Terminé !', 100);
                return { success: true, planning: planning, statistics };
            } else {
                throw new Error(this.shouldStop ? 'Génération annulée' : 'Impossible de générer un planning valide');
            }
            
        } catch (error) {
            console.error('Erreur lors de la génération:', error);
            return { success: false, error: error.message };
        } finally {
            this.isGenerating = false;
            this.shouldStop = false;
        }
    }
    
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
    
    selectRandomParticipants(available, needed, stats, config, currentWeek) {
        if (available.length <= needed) {
            return available;
        }
        
        // Filtrer selon les contraintes
        const eligible = this.filterByConstraints(available, stats, config, currentWeek);
        
        if (config.trueRandomization) {
            // Vraie randomisation avec équilibrage intelligent
            return this.selectWithTrueRandomization(eligible, needed, stats, config);
        } else {
            // Méthode classique par score
            return this.selectByScore(eligible, needed, stats, config);
        }
    }
    
    filterByConstraints(available, stats, config, currentWeek) {
        return available.filter(p => {
            const participantStat = stats[p];
            
            // Contrainte semaines consécutives
            if (participantStat.lastWeek === currentWeek - 1 && 
                participantStat.consecutiveWeeks >= config.maxConsecutive) {
                return false;
            }
            
            return true;
        });
    }
    
    selectWithTrueRandomization(eligible, needed, stats, config) {
        if (eligible.length <= needed) {
            return eligible;
        }
        
        // Grouper par nombre de participations pour équilibrer
        const groups = {};
        eligible.forEach(p => {
            const count = stats[p].weekCount;
            if (!groups[count]) groups[count] = [];
            groups[count].push(p);
        });
        
        // Commencer par ceux qui ont le moins participé
        const sorted = Object.keys(groups).sort((a, b) => parseInt(a) - parseInt(b));
        const selected = [];
        
        for (const count of sorted) {
            if (selected.length >= needed) break;
            
            const group = this.shuffleArray(groups[count]);
            const toTake = Math.min(needed - selected.length, group.length);
            selected.push(...group.slice(0, toTake));
        }
        
        // Si on a encore besoin, prendre au hasard parmi les restants
        if (selected.length < needed) {
            const remaining = eligible.filter(p => !selected.includes(p));
            const shuffledRemaining = this.shuffleArray(remaining);
            selected.push(...shuffledRemaining.slice(0, needed - selected.length));
        }
        
        return this.shuffleArray(selected.slice(0, needed));
    }
    
    selectByScore(eligible, needed, stats, config) {
        // Calculer les scores pour chaque participant
        const scores = eligible.map(p => ({
            participant: p,
            score: this.calculateParticipantScore(p, stats, config)
        }));
        
        // Trier par score (plus bas = priorité plus haute)
        scores.sort((a, b) => a.score - b.score);
        
        // Sélectionner les meilleurs participants
        return scores.slice(0, needed).map(s => s.participant);
    }
    
    calculateParticipantScore(participant, stats, config) {
        const participantStat = stats[participant];
        let score = participantStat.weekCount * 10; // Favoriser ceux qui ont moins participé
        
        // Pénalité pour les semaines consécutives récentes
        score += participantStat.consecutiveWeeks * 20;
        
        // Ajouter un peu d'aléatoire même dans le mode score
        score += Math.random() * 5;
        
        return score;
    }
    
    updateStats(participants, stats, week) {
        participants.forEach(p => {
            stats[p].weekCount++;
            
            // Gérer les semaines consécutives
            if (stats[p].lastWeek === week - 1) {
                stats[p].consecutiveWeeks++;
            } else {
                stats[p].consecutiveWeeks = 1;
            }
            stats[p].maxConsecutive = Math.max(stats[p].maxConsecutive, stats[p].consecutiveWeeks);
            stats[p].lastWeek = week;
            
            // Mettre à jour la co-présence
            participants.forEach(p2 => {
                if (p !== p2) {
                    stats[p].coPresence[p2]++;
                }
            });
        });
    }
    
    getAvailableParticipants(week, allParticipants, absences) {
        return allParticipants.filter(p => {
            const participantAbsences = absences[p] || [];
            return !participantAbsences.includes(week);
        });
    }
    
    getWeekDate(week, startDate) {
        const start = new Date(startDate);
        const weekDate = new Date(start);
        weekDate.setDate(start.getDate() + (week - 1) * 7);
        return weekDate.toISOString().split('T')[0];
    }
    
    calculateStatistics(planning, participants, config) {
        const stats = {
            totalWeeks: planning.length,
            totalParticipations: planning.reduce((sum, week) => sum + week.participants.length, 0),
            averageParticipations: 0,
            participantStats: {},
            balance: {
                min: Infinity,
                max: 0,
                variance: 0
            },
            randomizationUsed: config.trueRandomization
        };
        
        // Initialiser les statistiques des participants
        participants.forEach(p => {
            stats.participantStats[p] = {
                weekCount: 0,
                percentage: 0
            };
        });
        
        // Calculer les participations
        planning.forEach(week => {
            week.participants.forEach(p => {
                stats.participantStats[p].weekCount++;
            });
        });
        
        // Calculer les pourcentages et l'équilibrage
        const participations = [];
        participants.forEach(p => {
            const count = stats.participantStats[p].weekCount;
            stats.participantStats[p].percentage = Math.round((count / planning.length) * 100);
            participations.push(count);
            
            stats.balance.min = Math.min(stats.balance.min, count);
            stats.balance.max = Math.max(stats.balance.max, count);
        });
        
        // Calculer la variance
        const mean = participations.reduce((a, b) => a + b, 0) / participations.length;
        stats.balance.variance = Math.round(participations.reduce((sum, x) => sum + Math.pow(x - mean, 2), 0) / participations.length * 100) / 100;
        
        stats.averageParticipations = Math.round(mean * 100) / 100;
        
        return stats;
    }
    
    stop() {
        this.shouldStop = true;
    }
}

class UIManager {
    constructor(stateManager, planningGenerator) {
        this.stateManager = stateManager;
        this.planningGenerator = planningGenerator;
        this.currentStep = 1;
        this.nameValidationTimeout = null;
        
        this.init();
    }
    
    init() {
        console.log('Initialisation UIManager...');
        
        // Attendre que le DOM soit complètement chargé
        setTimeout(() => {
            this.setupEventListeners();
            this.setupStateSubscription();
            this.initializeForm();
            this.setupTheme();
            this.initializeParticipantNames();
            this.updateCoPresenceConfig();
            this.updateAbsencesUI();
            this.goToStep(1);
        }, 100);
    }
    
    setupEventListeners() {
        console.log('Configuration des event listeners...');
        
        // Navigation - FIX: Event delegation pour éviter les conflits
        document.addEventListener('click', (e) => {
            // Bouton Suivant
            if (e.target.id === 'nextBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.nextStep();
                return;
            }
            
            // Bouton Précédent
            if (e.target.id === 'prevBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.prevStep();
                return;
            }
            
            // Navigation via stepper
            const stepperStep = e.target.closest('.stepper-step');
            if (stepperStep && stepperStep.dataset.step) {
                e.preventDefault();
                e.stopPropagation();
                const stepNumber = parseInt(stepperStep.dataset.step);
                console.log(`Clic sur étape ${stepNumber}`);
                this.goToStep(stepNumber);
                return;
            }
            
            // Bouton de génération
            if (e.target.id === 'generateBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.generatePlanning();
                return;
            }
            
            // Bouton d'annulation
            if (e.target.id === 'cancelBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.cancelGeneration();
                return;
            }
            
            // Exports matriciels
            if (e.target.id === 'exportExcelMatrixBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.exportExcelMatrix();
                return;
            }
            
            if (e.target.id === 'exportPngMatrixBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.exportPngMatrix();
                return;
            }
            
            // Autres exports
            if (e.target.id === 'exportBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.exportPlanning();
                return;
            }
            
            // Gestion des noms
            if (e.target.id === 'resetNamesBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.resetParticipantNames();
                return;
            }
            
            if (e.target.id === 'importNamesBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.showImportModal();
                return;
            }
            
            // Modal
            if (e.target.id === 'closeImportModal' || e.target.id === 'cancelImportBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.closeImportModal();
                return;
            }
            
            if (e.target.id === 'confirmImportBtn') {
                e.preventDefault();
                e.stopPropagation();
                this.importParticipantNames();
                this.closeImportModal();
                return;
            }
            
            // Fermeture modal par backdrop
            if (e.target.classList.contains('modal-backdrop')) {
                e.preventDefault();
                e.stopPropagation();
                this.closeImportModal();
                return;
            }
            
            // Thème
            if (e.target.id === 'themeToggle' || e.target.closest('#themeToggle')) {
                e.preventDefault();
                e.stopPropagation();
                this.toggleTheme();
                return;
            }
            
            // Presets
            const presetButton = e.target.closest('.preset-item button');
            if (presetButton) {
                e.preventDefault();
                e.stopPropagation();
                const presetItem = e.target.closest('.preset-item');
                if (presetItem) {
                    this.applyPreset(presetItem.dataset.preset);
                }
                return;
            }
        });
        
        // Configuration des champs
        this.setupConfigListeners();
        
        console.log('Event listeners configurés avec delegation');
    }
    
    closeImportModal() {
        const modal = document.getElementById('importNamesModal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }
    
    applyPreset(presetName) {
        const presets = {
            small: { participants: 4, weeks: 12, participantsPerWeek: 2, maxConsecutive: 1 },
            medium: { participants: 6, weeks: 8, participantsPerWeek: 3, maxConsecutive: 2 },
            large: { participants: 8, weeks: 52, participantsPerWeek: 4, maxConsecutive: 3 }
        };
        
        const preset = presets[presetName];
        
        if (preset) {
            console.log(`Application du preset ${presetName}:`, preset);
            this.stateManager.updateConfig(preset);
            this.updateFormFromState();
            this.updateParticipantNamesUI();
            this.updateCoPresenceConfig();
            this.updateAbsencesUI();
            this.showToast('Template appliqué', 'Configuration mise à jour avec succès', 'success');
        }
    }
    
    initializeParticipantNames() {
        this.updateParticipantNamesUI();
    }
    
    updateParticipantNamesUI() {
        const { config, participantNames } = this.stateManager.getState();
        const container = document.getElementById('participantNamesGrid');
        
        if (!container) {
            console.warn('Container participantNamesGrid non trouvé');
            return;
        }
        
        container.innerHTML = '';
        
        for (let i = 0; i < config.participants; i++) {
            const fieldGroup = document.createElement('div');
            fieldGroup.className = 'name-field-group';
            
            const name = participantNames[i] || `Participant ${i + 1}`;
            
            fieldGroup.innerHTML = `
                <label class="form-label">
                    <div class="participant-avatar">${i + 1}</div>
                    Participant ${i + 1}
                </label>
                <input type="text" 
                       class="form-control name-input" 
                       value="${name}" 
                       data-participant="${i}"
                       maxlength="50"
                       placeholder="Nom du participant">
            `;
            
            const input = fieldGroup.querySelector('.name-input');
            
            // Event listeners pour l'input
            input.addEventListener('input', (e) => {
                e.stopPropagation();
                this.handleNameInput(i, e.target.value, e.target);
            });
            
            input.addEventListener('blur', (e) => {
                e.stopPropagation();
                this.validateName(e.target.value, e.target);
            });
            
            // Empêcher la propagation pour éviter les conflits
            input.addEventListener('click', (e) => {
                e.stopPropagation();
            });
            
            container.appendChild(fieldGroup);
        }
        
        console.log('Interface des noms mise à jour pour', config.participants, 'participants');
    }
    
    handleNameInput(index, value, input) {
        // Debounce la sauvegarde
        if (this.nameValidationTimeout) {
            clearTimeout(this.nameValidationTimeout);
        }
        
        // Sauvegarder immédiatement si le nom est valide
        if (this.validateName(value, input)) {
            this.stateManager.updateParticipantName(index, value);
            console.log(`Nom du participant ${index} mis à jour: ${value}`);
        }
        
        this.nameValidationTimeout = setTimeout(() => {
            if (this.validateName(value, input)) {
                this.stateManager.updateParticipantName(index, value);
            }
        }, 300);
    }
    
    validateName(name, input) {
        const rules = {
            nameMinLength: 1,
            nameMaxLength: 50,
            allowedChars: /^[a-zA-ZÀ-ÿ\s\-\.]+$/
        };
        
        let isValid = true;
        
        if (name.length < rules.nameMinLength || name.length > rules.nameMaxLength) {
            isValid = false;
        }
        
        if (name.length > 0 && !rules.allowedChars.test(name)) {
            isValid = false;
        }
        
        // Mettre à jour l'apparence de l'input
        if (input) {
            input.classList.remove('valid', 'invalid');
            if (name.length > 0) {
                input.classList.add(isValid ? 'valid' : 'invalid');
            }
        }
        
        return isValid;
    }
    
    resetParticipantNames() {
        const { config } = this.stateManager.getState();
        const defaultNames = [
            "Alice Martin", "Bob Dupont", "Claire Durand", 
            "David Moreau", "Emma Leroy", "Fabien Simon",
            "Gabrielle Petit", "Henri Lambert", "Isabelle Roux",
            "Julien Bernard", "Karine Dubois", "Lucas Girard"
        ];
        
        const newNames = [];
        for (let i = 0; i < config.participants; i++) {
            newNames.push(defaultNames[i] || `Participant ${i + 1}`);
        }
        
        this.stateManager.updateParticipantNames(newNames);
        this.updateParticipantNamesUI();
        this.showToast('Noms réinitialisés', 'Les noms par défaut ont été restaurés', 'success');
    }
    
    showImportModal() {
        const modal = document.getElementById('importNamesModal');
        const textarea = document.getElementById('importNamesTextarea');
        
        if (modal && textarea) {
            const { participantNames, config } = this.stateManager.getState();
            const currentNames = participantNames.slice(0, config.participants);
            textarea.value = currentNames.join('\n');
            modal.classList.remove('hidden');
            console.log('Modal d\'import des noms ouverte');
        }
    }
    
    importParticipantNames() {
        const textarea = document.getElementById('importNamesTextarea');
        if (!textarea) return;
        
        const lines = textarea.value.split('\n').map(line => line.trim()).filter(line => line.length > 0);
        const { config } = this.stateManager.getState();
        
        const newNames = [];
        for (let i = 0; i < config.participants; i++) {
            newNames.push(lines[i] || `Participant ${i + 1}`);
        }
        
        this.stateManager.updateParticipantNames(newNames);
        this.updateParticipantNamesUI();
        this.showToast('Noms importés', `${lines.length} noms ont été importés`, 'success');
    }
    
    setupConfigListeners() {
        const configFields = ['participants', 'weeks', 'participantsPerWeek', 'maxConsecutive', 'startDate'];
        
        configFields.forEach(field => {
            const element = document.getElementById(field);
            if (element) {
                element.addEventListener('change', (e) => {
                    e.stopPropagation();
                    const value = e.target.type === 'number' ? parseInt(e.target.value) : e.target.value;
                    console.log(`Configuration ${field} mise à jour:`, value);
                    
                    this.stateManager.updateConfig({
                        [field]: value
                    });
                    
                    if (field === 'participants') {
                        this.updateParticipantNamesUI();
                        this.updateCoPresenceConfig();
                        this.updateAbsencesUI();
                    }
                });
            }
        });
        
        // Checkboxes pour les options
        ['autoBalance', 'trueRandomization'].forEach(field => {
            const element = document.getElementById(field);
            if (element) {
                element.addEventListener('change', (e) => {
                    e.stopPropagation();
                    console.log(`Option ${field} mise à jour:`, e.target.checked);
                    this.stateManager.updateConfig({ [field]: e.target.checked });
                });
            }
        });
    }
    
    setupStateSubscription() {
        this.stateManager.subscribe((state) => {
            try {
                this.updateUI(state);
            } catch (error) {
                console.error('Erreur lors de la mise à jour de l\'UI:', error);
            }
        });
    }
    
    initializeForm() {
        const state = this.stateManager.getState();
        this.updateFormFromState();
        console.log('Formulaire initialisé avec l\'état:', state.config);
    }
    
    updateFormFromState() {
        const { config } = this.stateManager.getState();
        
        Object.keys(config).forEach(key => {
            const element = document.getElementById(key);
            if (element) {
                if (element.type === 'checkbox') {
                    element.checked = config[key];
                } else {
                    element.value = config[key];
                }
            }
        });
    }
    
    updateCoPresenceConfig() {
        const { config } = this.stateManager.getState();
        const container = document.getElementById('copresencePairs');
        
        if (!container) return;
        
        container.innerHTML = '';
        
        for (let i = 0; i < config.participants; i++) {
            for (let j = i + 1; j < config.participants; j++) {
                const pairDiv = document.createElement('div');
                pairDiv.className = 'copresence-pair';
                
                const key = `${i}-${j}`;
                const currentValue = config.maxCoPresence[key] || Math.ceil(config.weeks / 4);
                
                const name1 = this.stateManager.getParticipantName(i);
                const name2 = this.stateManager.getParticipantName(j);
                
                pairDiv.innerHTML = `
                    <label>${name1} - ${name2}</label>
                    <input type="number" min="1" max="20" value="${currentValue}" 
                           data-pair="${key}" class="form-control">
                `;
                
                const input = pairDiv.querySelector('input');
                input.addEventListener('change', (e) => {
                    e.stopPropagation();
                    const newCoPresence = { ...config.maxCoPresence };
                    newCoPresence[key] = parseInt(e.target.value);
                    this.stateManager.updateConfig({ maxCoPresence: newCoPresence });
                });
                
                container.appendChild(pairDiv);
            }
        }
    }
    
    updateAbsencesUI() {
        this.createParticipantTabs();
        this.createAbsenceCalendar();
    }
    
    createParticipantTabs() {
        const { config } = this.stateManager.getState();
        const container = document.getElementById('participantsTabs');
        
        if (!container) return;
        
        container.innerHTML = '';
        
        for (let i = 0; i < config.participants; i++) {
            const tab = document.createElement('button');
            tab.className = `participant-tab ${i === 0 ? 'active' : ''}`;
            tab.textContent = this.stateManager.getParticipantName(i);
            tab.dataset.participant = i;
            
            tab.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                document.querySelectorAll('.participant-tab').forEach(t => t.classList.remove('active'));
                e.target.classList.add('active');
                this.showParticipantAbsences(i);
            });
            
            container.appendChild(tab);
        }
    }
    
    createAbsenceCalendar() {
        const { config } = this.stateManager.getState();
        const container = document.getElementById('absenceCalendar');
        
        if (!container) return;
        
        const startDate = new Date(config.startDate);
        const weeks = [];
        
        for (let i = 0; i < config.weeks; i++) {
            const weekStart = new Date(startDate);
            weekStart.setDate(startDate.getDate() + i * 7);
            weeks.push({
                number: i + 1,
                date: weekStart,
                formatted: weekStart.toLocaleDateString('fr-FR')
            });
        }
        
        const participantName = this.stateManager.getParticipantName(0);
        
        container.innerHTML = `
            <h4>Calendrier des absences - ${participantName}</h4>
            <p class="form-help">Cliquez sur les semaines où le participant sera absent</p>
            <div class="weeks-grid">
                ${weeks.map(week => `
                    <div class="calendar-day" data-week="${week.number}" data-participant="0">
                        <div class="week-number">S${week.number}</div>
                        <div class="week-date">${week.formatted}</div>
                    </div>
                `).join('')}
            </div>
        `;
        
        // Ajouter les événements de clic
        container.querySelectorAll('.calendar-day').forEach(day => {
            day.addEventListener('click', (e) => {
                e.stopPropagation();
                const week = parseInt(e.currentTarget.dataset.week);
                const participant = parseInt(e.currentTarget.dataset.participant);
                this.toggleAbsence(participant, week);
                e.currentTarget.classList.toggle('absent');
            });
        });
        
        this.showParticipantAbsences(0);
    }
    
    showParticipantAbsences(participantId) {
        const { absences } = this.stateManager.getState();
        const container = document.getElementById('absenceCalendar');
        const title = container?.querySelector('h4');
        
        const participantName = this.stateManager.getParticipantName(participantId);
        
        if (title) {
            title.textContent = `Calendrier des absences - ${participantName}`;
        }
        
        // Mettre à jour les données des éléments
        container?.querySelectorAll('.calendar-day').forEach(day => {
            day.dataset.participant = participantId;
            const week = parseInt(day.dataset.week);
            const participantAbsences = absences[participantId] || [];
            
            if (participantAbsences.includes(week)) {
                day.classList.add('absent');
            } else {
                day.classList.remove('absent');
            }
        });
    }
    
    toggleAbsence(participant, week) {
        const { absences } = this.stateManager.getState();
        const participantAbsences = absences[participant] || [];
        
        let newAbsences = { ...absences };
        
        if (participantAbsences.includes(week)) {
            newAbsences[participant] = participantAbsences.filter(w => w !== week);
        } else {
            newAbsences[participant] = [...participantAbsences, week];
        }
        
        this.stateManager.setState({ absences: newAbsences });
    }
    
    updateGenerationSummary() {
        const { config, participantNames } = this.stateManager.getState();
        const container = document.getElementById('generationSummary');
        
        if (!container) return;
        
        const participantsList = participantNames.slice(0, config.participants).join(', ');
        
        container.innerHTML = `
            <div class="summary-item">
                <span class="summary-label">Participants:</span>
                <span class="summary-value">${config.participants}</span>
            </div>
            <div class="summary-item">
                <span class="summary-label">Semaines:</span>
                <span class="summary-value">${config.weeks}</span>
            </div>
            <div class="summary-item">
                <span class="summary-label">Par semaine:</span>
                <span class="summary-value">${config.participantsPerWeek}</span>
            </div>
            <div class="summary-item">
                <span class="summary-label">Algorithme:</span>
                <span class="summary-value">${config.trueRandomization ? '🎲 Aléatoire' : '⚙️ Optimisé'}</span>
            </div>
            <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--color-border);">
                <div class="summary-label" style="margin-bottom: 6px;">Participants:</div>
                <div style="font-size: 12px; color: var(--color-text-secondary);">${participantsList}</div>
            </div>
        `;
    }
    
    async generatePlanning() {
        const generateBtn = document.getElementById('generateBtn');
        const cancelBtn = document.getElementById('cancelBtn');
        const progressContainer = document.getElementById('generationProgress');
        const statusContainer = document.getElementById('generationStatus');
        
        if (!generateBtn || !cancelBtn || !progressContainer || !statusContainer) {
            console.error('Éléments de génération manquants');
            return;
        }
        
        // Masquer le statut et afficher la progression
        statusContainer.classList.add('hidden');
        progressContainer.classList.remove('hidden');
        generateBtn.classList.add('hidden');
        cancelBtn.classList.remove('hidden');
        
        const progressFill = document.getElementById('progressFill');
        const progressText = document.getElementById('progressText');
        const progressPercent = document.getElementById('progressPercent');
        
        try {
            const result = await this.planningGenerator.generate((text, percent) => {
                if (progressFill) progressFill.style.width = `${percent}%`;
                if (progressText) progressText.textContent = text;
                if (progressPercent) progressPercent.textContent = `${Math.round(percent)}%`;
            });
            
            if (result.success) {
                this.showToast('Succès', 'Planning généré avec succès !', 'success');
                this.goToStep(5);
            } else {
                this.showToast('Erreur', result.error, 'error');
            }
            
        } catch (error) {
            this.showToast('Erreur', error.message, 'error');
        } finally {
            // Restaurer l'interface
            statusContainer.classList.remove('hidden');
            progressContainer.classList.add('hidden');
            generateBtn.classList.remove('hidden');
            cancelBtn.classList.add('hidden');
        }
    }
    
    cancelGeneration() {
        this.planningGenerator.stop();
        this.showToast('Annulation', 'Génération annulée', 'info');
    }
    
    exportPlanning() {
        const format = document.getElementById('exportFormat')?.value || 'csv';
        const exportManager = new ExportManager(this.stateManager);
        const { planning, statistics } = this.stateManager.getState();
        
        try {
            exportManager.export(planning, statistics, format);
            this.showToast('Export', `Planning exporté en ${format.toUpperCase()}`, 'success');
        } catch (error) {
            this.showToast('Erreur d\'export', error.message, 'error');
        }
    }
    
    // NOUVELLES MÉTHODES : Exports matriciels
    exportExcelMatrix() {
        const { planning, config } = this.stateManager.getState();
        
        if (!planning || planning.length === 0) {
            this.showToast('Erreur', 'Aucun planning à exporter', 'error');
            return;
        }
        
        const exportManager = new ExportManager(this.stateManager);
        
        try {
            exportManager.exportExcelMatrix(planning, config);
            this.showToast('Export réussi', 'Export Excel matrice généré avec succès !', 'success');
        } catch (error) {
            console.error('Erreur export Excel matrice:', error);
            this.showToast('Erreur d\'export', error.message, 'error');
        }
    }
    
    exportPngMatrix() {
        const { planning, config } = this.stateManager.getState();
        
        if (!planning || planning.length === 0) {
            this.showToast('Erreur', 'Aucun planning à exporter', 'error');
            return;
        }
        
        const exportManager = new ExportManager(this.stateManager);
        
        try {
            exportManager.exportPngMatrix(planning, config);
            this.showToast('Export réussi', 'Export PNG matrice généré avec succès !', 'success');
        } catch (error) {
            console.error('Erreur export PNG matrice:', error);
            this.showToast('Erreur d\'export', error.message, 'error');
        }
    }
    
    nextStep() {
        console.log('NextStep appelé, currentStep:', this.currentStep);
        if (this.currentStep < 5) {
            this.goToStep(this.currentStep + 1);
        }
    }
    
    prevStep() {
        console.log('PrevStep appelé, currentStep:', this.currentStep);
        if (this.currentStep > 1) {
            this.goToStep(this.currentStep - 1);
        }
    }
    
    goToStep(step) {
        console.log(`Navigation vers l'étape ${step} (depuis ${this.currentStep})`);
        
        // Validation avant de passer à l'étape suivante
        if (step > this.currentStep && !this.validateCurrentStep()) {
            return;
        }
        
        this.currentStep = step;
        this.stateManager.updateUI({ currentStep: step });
        
        // Masquer toutes les sections
        document.querySelectorAll('.step-section').forEach((section) => {
            section.classList.remove('active');
            section.style.display = 'none';
        });
        
        // Afficher la section active
        const activeSection = document.querySelector(`.step-section[data-step="${step}"]`);
        if (activeSection) {
            activeSection.classList.add('active');
            activeSection.style.display = 'block';
            console.log(`Section ${step} activée`);
        } else {
            console.error(`Section ${step} non trouvée`);
        }
        
        // Mettre à jour le stepper
        document.querySelectorAll('.stepper-step').forEach(stepEl => {
            stepEl.classList.remove('active', 'completed');
            const stepNum = parseInt(stepEl.dataset.step);
            
            if (stepNum === step) {
                stepEl.classList.add('active');
            } else if (stepNum < step) {
                stepEl.classList.add('completed');
            }
        });
        
        // Mettre à jour les boutons de navigation
        const prevBtn = document.getElementById('prevBtn');
        const nextBtn = document.getElementById('nextBtn');
        
        if (prevBtn) {
            prevBtn.disabled = step === 1;
            prevBtn.style.opacity = step === 1 ? '0.5' : '1';
        }
        
        if (nextBtn) {
            if (step === 5) {
                nextBtn.textContent = 'Nouveau planning';
            } else {
                nextBtn.textContent = step === 4 ? 'Générer' : 'Suivant';
            }
        }
        
        // Actions spécifiques par étape
        this.handleStepActions(step);
    }
    
    validateCurrentStep() {
        const { config } = this.stateManager.getState();
        
        switch (this.currentStep) {
            case 1:
                if (config.participants < 3 || config.participants > 12) {
                    this.showToast('Validation', 'Le nombre de participants doit être entre 3 et 12', 'error');
                    return false;
                }
                if (config.participantsPerWeek >= config.participants) {
                    this.showToast('Validation', 'Le nombre de participants par semaine doit être inférieur au total', 'error');
                    return false;
                }
                break;
        }
        return true;
    }
    
    handleStepActions(step) {
        switch (step) {
            case 2:
                this.updateCoPresenceConfig();
                break;
            case 3:
                this.updateAbsencesUI();
                break;
            case 4:
                this.updateGenerationSummary();
                break;
            case 5:
                this.displayResults();
                break;
        }
    }
    
    displayResults() {
        const { planning, statistics } = this.stateManager.getState();
        
        if (!planning || planning.length === 0) {
            console.log('Pas de planning à afficher');
            return;
        }
        
        console.log('Affichage des résultats');
        this.displayPlanningTable(planning);
        this.displayStatistics(statistics);
    }
    
    displayPlanningTable(planning) {
        const container = document.getElementById('planningDisplay');
        
        if (!container) return;
        
        const table = document.createElement('table');
        table.className = 'planning-table';
        
        // En-tête
        table.innerHTML = `
            <thead>
                <tr>
                    <th>Semaine</th>
                    <th>Date</th>
                    <th>Participants</th>
                </tr>
            </thead>
            <tbody>
                ${planning.map(week => `
                    <tr>
                        <td>Semaine ${week.week}</td>
                        <td>${new Date(week.date).toLocaleDateString('fr-FR')}</td>
                        <td>
                            ${week.participants.map(p => 
                                `<span class="participant-chip">${this.stateManager.getParticipantName(p)}</span>`
                            ).join('')}
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        `;
        
        container.innerHTML = '<h3>Planning généré</h3>';
        container.appendChild(table);
    }
    
    displayStatistics(statistics) {
        const container = document.getElementById('statisticsPanel');
        
        if (!container || !statistics) return;
        
        container.innerHTML = `
            <h3>Statistiques</h3>
            <div class="stat-item">
                <span class="stat-label">Semaines totales</span>
                <span class="stat-value">${statistics.totalWeeks}</span>
            </div>
            <div class="stat-item">
                <span class="stat-label">Participations totales</span>
                <span class="stat-value">${statistics.totalParticipations}</span>
            </div>
            <div class="stat-item">
                <span class="stat-label">Moyenne par participant</span>
                <span class="stat-value">${statistics.averageParticipations}</span>
            </div>
            <div class="stat-item">
                <span class="stat-label">Équilibrage (min-max)</span>
                <span class="stat-value">${statistics.balance.min} - ${statistics.balance.max}</span>
            </div>
            <div class="stat-item">
                <span class="stat-label">Algorithme utilisé</span>
                <span class="stat-value">${statistics.randomizationUsed ? '🎲 Aléatoire' : '⚙️ Optimisé'}</span>
            </div>
            
            <h4 style="margin-top: 1rem;">Par participant</h4>
            ${Object.entries(statistics.participantStats).map(([participant, stats]) => `
                <div class="stat-item">
                    <span class="stat-label">${this.stateManager.getParticipantName(parseInt(participant))}</span>
                    <span class="stat-value">${stats.weekCount} (${stats.percentage}%)</span>
                </div>
            `).join('')}
        `;
    }
    
    setupTheme() {
        const savedTheme = localStorage.getItem('theme') || 'auto';
        this.applyTheme(savedTheme);
    }
    
    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-color-scheme') || 'light';
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        this.applyTheme(newTheme);
        localStorage.setItem('theme', newTheme);
    }
    
    applyTheme(theme) {
        document.documentElement.setAttribute('data-color-scheme', theme);
        const themeIcon = document.querySelector('.theme-icon');
        if (themeIcon) {
            themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
        }
    }
    
    updateUI(state) {
        // Interface réactive basée sur l'état
        this.updateFormFromState();
    }
    
    showToast(title, message, type = 'info') {
        const container = document.getElementById('toastContainer');
        
        if (!container) return;
        
        const toast = document.createElement('div');
        toast.className = `toast toast--${type}`;
        
        const icons = {
            success: '✅',
            error: '❌',
            warning: '⚠️',
            info: 'ℹ️'
        };
        
        toast.innerHTML = `
            <div class="toast-content">
                <div class="toast-icon">${icons[type]}</div>
                <div class="toast-message">
                    <div class="toast-title">${title}</div>
                    <p class="toast-text">${message}</p>
                </div>
            </div>
        `;
        
        container.appendChild(toast);
        
        // Animation d'apparition
        setTimeout(() => toast.classList.add('show'), 100);
        
        // Suppression automatique
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                if (container.contains(toast)) {
                    container.removeChild(toast);
                }
            }, 300);
        }, 5000);
    }
}

class ExportManager {
    constructor(stateManager) {
        this.stateManager = stateManager;
    }
    
    export(planning, statistics, format) {
        switch (format) {
            case 'csv':
                this.exportCSV(planning);
                break;
            case 'xlsx':
                this.exportExcel(planning, statistics);
                break;
            case 'png':
                this.exportPNG();
                break;
            case 'pdf':
                this.exportPDF(planning, statistics);
                break;
            default:
                throw new Error('Format non supporté');
        }
    }
    
    exportCSV(planning) {
        const headers = ['Semaine', 'Date', 'Participants'];
        const rows = planning.map(week => [
            `Semaine ${week.week}`,
            new Date(week.date).toLocaleDateString('fr-FR'),
            week.participants.map(p => this.stateManager.getParticipantName(p)).join('; ')
        ]);
        
        const csvContent = [headers, ...rows]
            .map(row => row.map(cell => `"${cell}"`).join(','))
            .join('\n');
        
        this.downloadFile(csvContent, 'planning.csv', 'text/csv');
    }
    
    exportExcel(planning, statistics) {
        if (typeof XLSX === 'undefined') {
            throw new Error('Bibliothèque Excel non disponible');
        }
        
        const wb = XLSX.utils.book_new();
        
        // Feuille planning
        const planningData = [
            ['Semaine', 'Date', 'Participants'],
            ...planning.map(week => [
                `Semaine ${week.week}`,
                new Date(week.date).toLocaleDateString('fr-FR'),
                week.participants.map(p => this.stateManager.getParticipantName(p)).join(', ')
            ])
        ];
        
        const ws1 = XLSX.utils.aoa_to_sheet(planningData);
        XLSX.utils.book_append_sheet(wb, ws1, 'Planning');
        
        // Feuille statistiques
        if (statistics) {
            const statsData = [
                ['Participant', 'Nombre de semaines', 'Pourcentage'],
                ...Object.entries(statistics.participantStats).map(([participant, stats]) => [
                    this.stateManager.getParticipantName(parseInt(participant)),
                    stats.weekCount,
                    `${stats.percentage}%`
                ])
            ];
            
            const ws2 = XLSX.utils.aoa_to_sheet(statsData);
            XLSX.utils.book_append_sheet(wb, ws2, 'Statistiques');
        }
        
        XLSX.writeFile(wb, 'planning.xlsx');
    }
    
    exportPNG() {
        const element = document.getElementById('planningDisplay');
        
        if (typeof html2canvas === 'undefined') {
            throw new Error('Bibliothèque PNG non disponible');
        }
        
        html2canvas(element).then(canvas => {
            const link = document.createElement('a');
            link.download = 'planning.png';
            link.href = canvas.toDataURL();
            link.click();
        });
    }
    
    exportPDF(planning, statistics) {
        if (typeof window.jspdf === 'undefined') {
            throw new Error('Bibliothèque PDF non disponible');
        }
        
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        
        doc.setFontSize(20);
        doc.text('Planning Généré', 20, 30);
        
        let y = 50;
        
        planning.forEach((week, index) => {
            if (y > 250) {
                doc.addPage();
                y = 30;
            }
            
            doc.setFontSize(12);
            doc.text(`Semaine ${week.week} - ${new Date(week.date).toLocaleDateString('fr-FR')}`, 20, y);
            y += 7;
            
            doc.setFontSize(10);
            const participantNames = week.participants.map(p => this.stateManager.getParticipantName(p)).join(', ');
            doc.text(`Participants: ${participantNames}`, 30, y);
            y += 12;
        });
        
        doc.save('planning.pdf');
    }
    
    // NOUVELLE MÉTHODE : Export Excel matriciel
    exportExcelMatrix(planning, config) {
        if (typeof XLSX === 'undefined') {
            throw new Error('Bibliothèque Excel non disponible');
        }
        
        try {
            const wb = XLSX.utils.book_new();
            const matrix = this.generateMatrixData(planning, config);
            const ws = XLSX.utils.aoa_to_sheet(matrix);
            
            // Styling basique
            const range = XLSX.utils.decode_range(ws['!ref']);
            for (let R = range.s.r; R <= range.e.r; ++R) {
                for (let C = range.s.c; C <= range.e.c; ++C) {
                    const cell_address = XLSX.utils.encode_cell({c:C, r:R});
                    if (!ws[cell_address]) continue;
                    
                    if (R === 0 || C === 0) {
                        // En-têtes
                        ws[cell_address].s = {
                            font: { bold: true },
                            fill: { fgColor: { rgb: "E8F4F8" } },
                            border: {
                                top: { style: "thin", color: { rgb: "000000" } },
                                bottom: { style: "thin", color: { rgb: "000000" } },
                                left: { style: "thin", color: { rgb: "000000" } },
                                right: { style: "thin", color: { rgb: "000000" } }
                            }
                        };
                    } else {
                        // Données
                        ws[cell_address].s = {
                            border: {
                                top: { style: "thin", color: { rgb: "CCCCCC" } },
                                bottom: { style: "thin", color: { rgb: "CCCCCC" } },
                                left: { style: "thin", color: { rgb: "CCCCCC" } },
                                right: { style: "thin", color: { rgb: "CCCCCC" } }
                            },
                            alignment: { horizontal: "center", vertical: "center" }
                        };
                        
                        // Couleurs selon le contenu
                        if (ws[cell_address].v === '✓') {
                            ws[cell_address].s.fill = { fgColor: { rgb: "D4EDDA" } };
                        } else if (ws[cell_address].v === '✗') {
                            ws[cell_address].s.fill = { fgColor: { rgb: "F8D7DA" } };
                        }
                    }
                }
            }
            
            XLSX.utils.book_append_sheet(wb, ws, 'Planning Matrice');
            
            const fileName = `planning_matrice_${this.formatDateForFilename(new Date())}.xlsx`;
            XLSX.writeFile(wb, fileName);
            
            console.log('Export Excel matrice réussi');
            
        } catch (error) {
            console.error('Erreur export Excel matrice:', error);
            throw new Error('Erreur lors de l\'export Excel matrice');
        }
    }
    
    // NOUVELLE MÉTHODE : Export PNG matriciel
    exportPngMatrix(planning, config) {
        if (typeof html2canvas === 'undefined') {
            throw new Error('Bibliothèque PNG non disponible');
        }
        
        try {
            // Créer un tableau HTML temporaire
            const table = this.createMatrixTable(planning, config);
            
            // Ajouter au DOM temporairement
            table.style.position = 'absolute';
            table.style.top = '-9999px';
            table.style.left = '-9999px';
            document.body.appendChild(table);
            
            // Capturer avec html2canvas
            html2canvas(table, {
                backgroundColor: '#ffffff',
                scale: 2,
                useCORS: true,
                allowTaint: true
            }).then(canvas => {
                // Télécharger l'image
                const link = document.createElement('a');
                link.download = `planning_matrice_${this.formatDateForFilename(new Date())}.png`;
                link.href = canvas.toDataURL('image/png');
                link.click();
                
                // Nettoyer
                document.body.removeChild(table);
                
                console.log('Export PNG matrice réussi');
            }).catch(error => {
                document.body.removeChild(table);
                throw error;
            });
            
        } catch (error) {
            console.error('Erreur export PNG matrice:', error);
            throw new Error('Erreur lors de l\'export PNG matrice');
        }
    }
    
    // MÉTHODE UTILITAIRE : Générer les données matricielles
    generateMatrixData(planning, config) {
        const participantNames = this.getParticipantNames(config);
        const { absences } = this.stateManager.getState();
        const matrix = [];
        
        // En-tête avec dates
        const header = ['Participant'];
        for (let w = 0; w < config.weeks; w++) {
            const date = this.getWeekDate(w, config.startDate);
            header.push(date.toLocaleDateString('fr-FR'));
        }
        matrix.push(header);
        
        // Lignes participants
        for (let p = 0; p < config.participants; p++) {
            const row = [participantNames[p]];
            
            for (let w = 0; w < config.weeks; w++) {
                const weekNumber = w + 1;
                
                // Vérifier si le participant participe cette semaine
                const weekPlanning = planning.find(week => week.week === weekNumber);
                const isParticipating = weekPlanning && weekPlanning.participants.includes(p);
                
                // Vérifier si le participant est absent cette semaine
                const participantAbsences = absences[p] || [];
                const isAbsent = participantAbsences.includes(weekNumber);
                
                if (isAbsent) {
                    row.push('✗');
                } else if (isParticipating) {
                    row.push('✓');
                } else {
                    row.push('');
                }
            }
            matrix.push(row);
        }
        
        return matrix;
    }
    
    // MÉTHODE UTILITAIRE : Créer tableau HTML pour PNG
    createMatrixTable(planning, config) {
        const matrix = this.generateMatrixData(planning, config);
        
        const table = document.createElement('table');
        table.className = 'matrix-table';
        table.style.fontFamily = 'Arial, sans-serif';
        table.style.borderCollapse = 'collapse';
        table.style.backgroundColor = '#ffffff';
        table.style.minWidth = '800px';
        
        // En-tête
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        
        matrix[0].forEach(cell => {
            const th = document.createElement('th');
            th.textContent = cell;
            th.style.padding = '8px 12px';
            th.style.backgroundColor = '#f8f9fa';
            th.style.border = '1px solid #dee2e6';
            th.style.fontWeight = 'bold';
            th.style.textAlign = 'center';
            th.style.whiteSpace = 'nowrap';
            headerRow.appendChild(th);
        });
        
        thead.appendChild(headerRow);
        table.appendChild(thead);
        
        // Corps du tableau
        const tbody = document.createElement('tbody');
        
        for (let i = 1; i < matrix.length; i++) {
            const row = document.createElement('tr');
            
            matrix[i].forEach((cell, j) => {
                const td = document.createElement('td');
                td.textContent = cell;
                td.style.padding = '8px 12px';
                td.style.border = '1px solid #dee2e6';
                
                if (j === 0) {
                    // Première colonne (noms)
                    td.style.fontWeight = 'bold';
                    td.style.backgroundColor = '#f1f3f4';
                    td.style.textAlign = 'left';
                } else {
                    // Données
                    td.style.textAlign = 'center';
                    
                    if (cell === '✓') {
                        td.style.backgroundColor = '#d4edda';
                        td.style.color = '#155724';
                        td.style.fontSize = '16px';
                        td.style.fontWeight = 'bold';
                    } else if (cell === '✗') {
                        td.style.backgroundColor = '#f8d7da';
                        td.style.color = '#721c24';
                        td.style.fontSize = '16px';
                        td.style.fontWeight = 'bold';
                    } else {
                        td.style.color = '#6c757d';
                    }
                }
                
                row.appendChild(td);
            });
            
            tbody.appendChild(row);
        }
        
        table.appendChild(tbody);
        return table;
    }
    
    // MÉTHODE UTILITAIRE : Obtenir les noms des participants
    getParticipantNames(config) {
        const names = [];
        for (let i = 0; i < config.participants; i++) {
            names.push(this.stateManager.getParticipantName(i));
        }
        return names;
    }
    
    // MÉTHODE UTILITAIRE : Obtenir la date d'une semaine
    getWeekDate(weekIndex, startDate) {
        const start = new Date(startDate);
        const weekDate = new Date(start);
        weekDate.setDate(start.getDate() + weekIndex * 7);
        return weekDate;
    }
    
    // MÉTHODE UTILITAIRE : Formatter date pour nom de fichier
    formatDateForFilename(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        
        return `${year}${month}${day}_${hours}${minutes}`;
    }
    
    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
    }
}

// ============================================================================
// INITIALISATION DE L'APPLICATION
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM chargé, initialisation de l\'application...');
    
    try {
        // Initialiser les composants
        const stateManager = new StateManager();
        const planningGenerator = new PlanningGenerator(stateManager);
        const uiManager = new UIManager(stateManager, planningGenerator);
        
        // Rendre disponible globalement pour le débogage
        window.app = {
            stateManager,
            planningGenerator,
            uiManager
        };
        
        console.log('✅ Application de génération de planning initialisée avec succès');
        console.log('🆕 Nouvelles fonctionnalités disponibles:');
        console.log('   - ✅ Gestion des noms de participants avec sauvegarde automatique');
        console.log('   - ✅ Algorithme de génération aléatoire authentique');
        console.log('   - ✅ Interface améliorée avec vrais noms partout');
        console.log('   - ✅ Export avec noms personnalisés');
        console.log('   - 🆕 Export Excel (Matrice) avec dates en colonnes');
        console.log('   - 🆕 Export PNG (Matrice) avec tableau visuel');
        console.log('   - 🔧 Navigation corrigée entre les étapes');
        console.log('   - 🔧 Édition des noms fonctionnelle');
        console.log('   - 🔧 Templates prédéfinis opérationnels');
        
    } catch (error) {
        console.error('❌ Erreur lors de l\'initialisation:', error);
    }
});