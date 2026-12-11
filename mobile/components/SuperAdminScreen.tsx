import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    SafeAreaView,
    StatusBar,
    TextInput,
    Alert,
    Platform,
    Modal,
    ActivityIndicator,
    KeyboardAvoidingView,
    Image,
    Share
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import SafeImage from './SafeImage';
import {
    Trophy,
    Users,
    Shield,
    Plus,
    LogOut,
    Play,
    KeyRound,
    Lock,
    Building,
    Phone,
    UserPlus,
    Eye,
    EyeOff,
    ChevronDown,
    Trash2,
    Sparkles,
    CheckSquare,
    Square,
    Crown,
    Edit2,
    X,
    Save,
    Layers,
    Radio,
    Search,
    Filter,
    Copy,
    RotateCcw,
    Check,
    ArrowRight,
    FileText,
    ExternalLink,
    RefreshCw,
    Camera,
    Upload,
    User,
    TrendingUp,
    HeartPulse,
    ArrowLeftRight,
    Calendar,
    Clock,
    Gavel,
    Download,
    ArrowUp,
    ArrowDown,
    GripVertical
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ExpoClipboard from 'expo-clipboard';
import TournamentHubModal from './TournamentHubModal';
import ManageCredentialsModal from './ManageCredentialsModal';
import AddTeamModal from './AddTeamModal';
import AddPlayerModal from './AddPlayerModal';
import ReplaceInjuredModal from './ReplaceInjuredModal';
import TradePlayersModal from './TradePlayersModal';
import ExportReportModal, { ExportModuleType } from './ExportReportModal';
import DraggableReorderList from './DraggableReorderList';
import SpectatorAnalyticsModal from './SpectatorAnalyticsModal';
import { DatePickerModal, TimePickerModal } from './DateTimePickerModal';
import { apiFetch, getApiUrl } from '../lib/api';
import socket from '../lib/socket';
import { getBudgetUnits, parseSmartBasePrice } from '../lib/currency';
import { checkForAppUpdates } from '../lib/updateManager';
import { toast, ToastOverlay } from '../lib/toast';
import { handleExportCSVAction, SLOTS_TEMPLATE_CSV, buildSlotsAssignmentTemplateCSV, parseSlotImportCSV } from '../lib/csvExport';
import { sortSoldPlayersChronologically, sortSlotPlayers, sortPlayersPool } from '../lib/playerOrder';
import { useAppTheme, useThemedStyles } from '../lib/theme';
import { buildPublicAuctionShareMessage, buildPlayerRegShareMessage } from '../lib/shareLinks';

const DEFAULT_SLABS_L_CR = [
    { from: 0, fromUnit: 'L', upTo: 1, toUnit: 'Cr', increment: 10, incrementUnit: 'L', label: 'Up to ₹1 Cr (100 L)' },
    { from: 1, fromUnit: 'Cr', upTo: 5, toUnit: 'Cr', increment: 25, incrementUnit: 'L', label: '₹1 Cr - ₹5 Cr (500 L)' },
    { from: 5, fromUnit: 'Cr', upTo: 10, toUnit: 'Cr', increment: 50, incrementUnit: 'L', label: '₹5 Cr - ₹10 Cr (1000 L)' },
    { from: 10, fromUnit: 'Cr', upTo: 999999, toUnit: 'Cr', increment: 100, incrementUnit: 'L', label: 'Above ₹10 Cr (> 1000 L)' }
];

const DEFAULT_SLABS_K_L = [
    { from: 0, fromUnit: 'K', upTo: 100, toUnit: 'K', increment: 5, incrementUnit: 'K', label: 'Up to ₹1 L (100 K)' },
    { from: 1, fromUnit: 'L', upTo: 5, toUnit: 'L', increment: 10, incrementUnit: 'K', label: '₹1 L - ₹5 L (500 K)' },
    { from: 5, fromUnit: 'L', upTo: 10, toUnit: 'L', increment: 25, incrementUnit: 'K', label: '₹5 L - ₹10 L (1000 K)' },
    { from: 10, fromUnit: 'L', upTo: 999999, toUnit: 'L', increment: 50, incrementUnit: 'K', label: 'Above ₹10 L (> 1000 K)' }
];

export type SuperAdminTab = 'tournaments' | 'teams' | 'players' | 'slots' | 'credentials' | 'transfers' | 'analytics';

export interface SuperAdminScreenProps {
    user?: any;
    onUpdateUser?: (updated: any) => void;
    onSelectTournamentId?: (tournamentId: string) => void;
    onLogout: () => void;
    onLaunchConsole: (tournamentId: string) => void;
    onLaunchBiddingRoom: (tournamentId: string) => void;
    onOpenSpectator?: (tournamentId: string) => void;
    onOpenPlayerRegistration?: (tournamentId: string) => void;
}

export const SuperAdminScreen: React.FC<SuperAdminScreenProps> = ({
    user,
    onUpdateUser,
    onSelectTournamentId,
    onLogout,
    onLaunchConsole,
    onLaunchBiddingRoom,
    onOpenSpectator = () => { },
    onOpenPlayerRegistration = () => { }
}) => {
    const { isDark, colors } = useAppTheme();
    const styles = useThemedStyles(rawStyles);
    const [tournaments, setTournaments] = useState<any[]>([]);
    const [selectedTournament, setSelectedTournament] = useState<any>(null);

    useEffect(() => {
        socket.connect();
        const onViewsUpdated = (data: any) => {
            if (!data?.tournamentId || data.viewsCount === undefined) return;
            setTournaments(prev => prev.map(t => String(t._id) === String(data.tournamentId) ? { ...t, viewsCount: data.viewsCount } : t));
        };
        const onLiveViewersUpdated = (data: any) => {
            if (!data?.tournamentId || data.liveViewers === undefined) return;
            setTournaments(prev => prev.map(t => String(t._id) === String(data.tournamentId) ? {
                ...t,
                liveViewers: data.liveViewers,
                peakLiveViewers: Math.max(Number(t.peakLiveViewers) || 0, Number(data.peakLiveViewers) || 0, Number(data.liveViewers) || 0)
            } : t));
        };
        socket.on('tournament_views_updated', onViewsUpdated);
        socket.on('live_viewers_updated', onLiveViewersUpdated);
        return () => {
            socket.off('tournament_views_updated', onViewsUpdated);
            socket.off('live_viewers_updated', onLiveViewersUpdated);
        };
    }, []);

    useEffect(() => {
        if (onSelectTournamentId) {
            onSelectTournamentId(selectedTournament?._id || selectedTournament?.id || '');
        }
    }, [selectedTournament?._id, selectedTournament?.id]);
    const { largeUnit, smallUnit, largeName, smallName, isKtoL, formatAmount, formatPrice, formatSlotBasePrices } = getBudgetUnits(selectedTournament);
    const [hubModalVisible, setHubModalVisible] = useState(false);
    const [analyticsTournament, setAnalyticsTournament] = useState<any>(null);
    const [isDraggingReorder, setIsDraggingReorder] = useState(false);
    const [credentialsModalVisible, setCredentialsModalVisible] = useState(false);
    const [initialEditCred, setInitialEditCred] = useState<any>(null);
    const [tourneyDropdownVisible, setTourneyDropdownVisible] = useState(false);
    const [activeTab, setActiveTab] = useState<SuperAdminTab>('tournaments');

    // Scoped entities for selected tournament
    const [teams, setTeams] = useState<any[]>([]);
    const [players, setPlayers] = useState<any[]>([]);
    const [slots, setSlots] = useState<any[]>([]);
    const [credentialsList, setCredentialsList] = useState<any[]>([]);

    // Tournaments Tab States
    const [tourneyFilter, setTourneyFilter] = useState<'ALL' | 'LIVE' | 'UPCOMING' | 'COMPLETED'>('ALL');
    const [createTourneyModalVisible, setCreateTourneyModalVisible] = useState(false);
    const [newTourneyName, setNewTourneyName] = useState('');
    const [newTourneySquadLimit, setNewTourneySquadLimit] = useState('25');
    const [newTourneyScale, setNewTourneyScale] = useState<'L_TO_CR' | 'K_TO_L'>('L_TO_CR');
    const [newTourneyLogo, setNewTourneyLogo] = useState('');

    // Profile Management States
    const [profileModalVisible, setProfileModalVisible] = useState(false);
    const [profileActiveTab, setProfileActiveTab] = useState<'info' | 'password'>('info');
    const [profileName, setProfileName] = useState(user?.name || '');
    const [profileOrg, setProfileOrg] = useState(user?.organizationName || user?.organization_name || '');
    const [profilePhone, setProfilePhone] = useState(user?.phone || '');
    const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
    const [profileNewPassword, setProfileNewPassword] = useState('');
    const [profileConfirmPassword, setProfileConfirmPassword] = useState('');
    const [profileShowPass, setProfileShowPass] = useState(false);
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

    useEffect(() => {
        if (user) {
            setProfileName(user.name || '');
            setProfileOrg(user.organizationName || user.organization_name || '');
            setProfilePhone(user.phone || '');
        }
    }, [user]);

    // Teams Tab States
    const [newTeamName, setNewTeamName] = useState('');
    const [newTeamShort, setNewTeamShort] = useState('');
    const [newTeamBudget, setNewTeamBudget] = useState('100');
    const [newTeamLogo, setNewTeamLogo] = useState('');
    const [isOwnerCaptain, setIsOwnerCaptain] = useState(false);
    const [captainName, setCaptainName] = useState('');
    const [captainPhoto, setCaptainPhoto] = useState('');
    const [captainPrice, setCaptainPrice] = useState('15');
    const [viewingSquadTeam, setViewingSquadTeam] = useState<any>(null);
    const [squadModalVisible, setSquadModalVisible] = useState(false);
    const [transfers, setTransfers] = useState<any[]>([]);
    const [replaceModalVisible, setReplaceModalVisible] = useState(false);
    const [replaceTeam, setReplaceTeam] = useState<any>(null);
    const [replacePlayer, setReplacePlayer] = useState<any>(null);
    const [tradeModalVisible, setTradeModalVisible] = useState(false);
    const [exportModalState, setExportModalState] = useState<{ visible: boolean; type: ExportModuleType }>({
        visible: false,
        type: 'summary'
    });
    const [directSellModalVisible, setDirectSellModalVisible] = useState(false);
    const [directSellPlayer, setDirectSellPlayer] = useState<any>(null);
    const [directSellTeamId, setDirectSellTeamId] = useState<string>('');
    const [directSellPrice, setDirectSellPrice] = useState<string>('');
    const [savingDirectSell, setSavingDirectSell] = useState<boolean>(false);

    // Players Tab States
    const [playerSearchQuery, setPlayerSearchQuery] = useState('');
    const [playerRoleFilter, setPlayerRoleFilter] = useState('ALL');
    const [playerStatusFilter, setPlayerStatusFilter] = useState('ALL');
    const [playerSortBy, setPlayerSortBy] = useState<'default' | 'name_asc' | 'name_desc' | 'city_asc' | 'city_desc'>('default');
    const [newPlayerName, setNewPlayerName] = useState('');
    const [newPlayerCategory, setNewPlayerCategory] = useState('Batsman');
    const [newPlayerBase, setNewPlayerBase] = useState('20');
    const [newPlayerImage, setNewPlayerImage] = useState('');

    // Slots Tab States
    const [selectedSlot, setSelectedSlot] = useState<any>(null);
    const [editingSlot, setEditingSlot] = useState<any>(null);
    const [newSlotName, setNewSlotName] = useState('');
    const [newSlotRole, setNewSlotRole] = useState('Batsman');
    const [newSlotBasePrice, setNewSlotBasePrice] = useState(isKtoL ? '20' : '100');
    const [slotSearchQuery, setSlotSearchQuery] = useState('');
    const [slotRoleFilter, setSlotRoleFilter] = useState('ALL');
    const [savingSlot, setSavingSlot] = useState(false);

    // Credentials Tab States
    const [showPasswords, setShowPasswords] = useState<{ [key: string]: boolean }>({});
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Edit Tournament Modal States
    const [editTourneyModalVisible, setEditTourneyModalVisible] = useState(false);
    const [editingTourney, setEditingTourney] = useState<any>(null);
    const [editTourneyName, setEditTourneyName] = useState('');
    const [editTourneySquadLimit, setEditTourneySquadLimit] = useState('25');
    const [editTourneyCityLimit, setEditTourneyCityLimit] = useState('');
    const [editTourneyScale, setEditTourneyScale] = useState<'L_TO_CR' | 'K_TO_L'>('L_TO_CR');
    const [editTourneyAuctionType, setEditTourneyAuctionType] = useState<'owner_driven' | 'admin_driven'>('owner_driven');
    const [editTourneyStartDate, setEditTourneyStartDate] = useState('');
    const [editTourneyTime, setEditTourneyTime] = useState('');
    const [editTourneyLogo, setEditTourneyLogo] = useState('');
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [editTourneyBidRules, setEditTourneyBidRules] = useState<any[]>(DEFAULT_SLABS_L_CR);
    const [savingTourney, setSavingTourney] = useState(false);

    // Edit Player Modal States
    const [addTeamModalVisible, setAddTeamModalVisible] = useState(false);
    const [editingTeamData, setEditingTeamData] = useState<any>(null);
    const [addPlayerModalVisible, setAddPlayerModalVisible] = useState(false);
    const [editingPlayerData, setEditingPlayerData] = useState<any>(null);
    const [editPlayerModalVisible, setEditPlayerModalVisible] = useState(false);
    const [editingPlayer, setEditingPlayer] = useState<any>(null);
    const [editPlayerName, setEditPlayerName] = useState('');
    const [editPlayerCategory, setEditPlayerCategory] = useState('Batsman');
    const [editPlayerBattingStyle, setEditPlayerBattingStyle] = useState('Right-Hand Bat');
    const [editPlayerBowlingStyle, setEditPlayerBowlingStyle] = useState('Right-Arm Medium');
    const [editPlayerBasePrice, setEditPlayerBasePrice] = useState('20');
    const [editPlayerAge, setEditPlayerAge] = useState('');
    const [editPlayerCity, setEditPlayerCity] = useState('');
    const [editPlayerCricHeroes, setEditPlayerCricHeroes] = useState('');
    const [editPlayerImage, setEditPlayerImage] = useState('');
    const [editPlayerMatches, setEditPlayerMatches] = useState('0');
    const [editPlayerRuns, setEditPlayerRuns] = useState('0');
    const [editPlayerWickets, setEditPlayerWickets] = useState('0');
    const [editPlayerEconomy, setEditPlayerEconomy] = useState('');
    const [savingPlayer, setSavingPlayer] = useState(false);

    // Image Picker Helper with 1:1 Frame Cropping
    const pickImageWith1to1Crop = async (): Promise<string | null> => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                toast.warning('Permission Denied', 'Gallery access permission is needed to pick and crop photos.');
                return null;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsEditing: true,
                aspect: [1, 1], // Exactly 1:1 square crop frame!
                quality: 0.7,
                base64: true
            });

            if (!result.canceled && result.assets && result.assets.length > 0) {
                const asset = result.assets[0];
                return asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
            }
            return null;
        } catch (err: any) {
            toast.error('Image Picker Error', err.message || 'Failed to select image');
            return null;
        }
    };

    const handlePickTeamLogo = async () => {
        const cropped = await pickImageWith1to1Crop();
        if (cropped) setNewTeamLogo(cropped);
    };

    const handlePickCaptainPhoto = async () => {
        const cropped = await pickImageWith1to1Crop();
        if (cropped) setCaptainPhoto(cropped);
    };

    const handlePickNewPlayerImage = async () => {
        const cropped = await pickImageWith1to1Crop();
        if (cropped) setNewPlayerImage(cropped);
    };

    const handlePickEditPlayerImage = async () => {
        const cropped = await pickImageWith1to1Crop();
        if (cropped) setEditPlayerImage(cropped);
    };

    const handlePickNewTourneyLogo = async () => {
        const cropped = await pickImageWith1to1Crop();
        if (cropped) setNewTourneyLogo(cropped);
    };

    const handlePickEditTourneyLogo = async () => {
        const cropped = await pickImageWith1to1Crop();
        if (cropped) setEditTourneyLogo(cropped);
    };

    useEffect(() => {
        fetchTournaments();
    }, [user?._id, user?.id]);

    useEffect(() => {
        if (selectedTournament?._id) {
            fetchTournamentDetails(selectedTournament._id);
        }
    }, [selectedTournament?._id, activeTab]);

    // Keep slot base price aligned with current tournament currency scale
    useEffect(() => {
        setNewSlotBasePrice(isKtoL ? '20' : '100');
        setNewPlayerBase(isKtoL ? '10' : '20');
    }, [isKtoL]);

    const fetchTournaments = async () => {
        try {
            const uid = user?._id || user?.id || '';
            const uname = user?.username || '';
            const queryParams = uid ? `?userId=${encodeURIComponent(uid)}&username=${encodeURIComponent(uname)}` : '';
            const res = await apiFetch(`/api/tournaments${queryParams}`);
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
                setTournaments(data);
                if (!selectedTournament || !data.some((t: any) => t._id === selectedTournament._id)) {
                    setSelectedTournament(data[0]);
                }
            } else {
                setTournaments([]);
                setSelectedTournament(null);
            }
        } catch {
            setTournaments([]);
            setSelectedTournament(null);
        }
    };

    const fetchTournamentDetails = async (tId: string) => {
        try {
            const [teamRes, playRes, slotRes, credRes, transRes] = await Promise.all([
                apiFetch(`/api/teams/${tId}`).then(r => r.json()).catch(() => []),
                apiFetch(`/api/players/${tId}`).then(r => r.json()).catch(() => []),
                apiFetch(`/api/tournaments/${tId}/slots`).then(r => r.json()).catch(() => []),
                apiFetch(`/api/tournaments/${tId}/credentials`).then(r => r.json()).catch(() => ({ credentials: [] })),
                apiFetch(`/api/tournaments/${tId}/transfers`).then(r => r.json()).catch(() => [])
            ]);

            if (Array.isArray(teamRes)) setTeams(teamRes);
            if (Array.isArray(playRes)) setPlayers(playRes);
            if (Array.isArray(transRes)) setTransfers(transRes);

            if (Array.isArray(slotRes)) {
                setSlots(slotRes);
                setSelectedSlot((prev: any) => {
                    if (!prev) return slotRes.length > 0 ? slotRes[0] : null;
                    const stillExists = slotRes.find((s: any) => s._id === prev._id);
                    return stillExists || (slotRes.length > 0 ? slotRes[0] : null);
                });
            } else {
                setSlots([]);
                setSelectedSlot(null);
            }

            if (credRes?.credentials && Array.isArray(credRes.credentials)) {
                setCredentialsList(credRes.credentials);
            } else if (Array.isArray(credRes)) {
                setCredentialsList(credRes);
            } else {
                setCredentialsList([]);
            }
        } catch {
            setTeams([]);
            setPlayers([]);
            setSlots([]);
            setSelectedSlot(null);
            setCredentialsList([]);
        }
    };

    // --- TOURNAMENTS HANDLERS ---
    const handleCreateTournament = async () => {
        if (!newTourneyName.trim()) {
            toast.warning('Required Field', 'Please enter a tournament name.');
            return;
        }
        const squadLimit = parseInt(newTourneySquadLimit) || 25;
        const defaultRules = newTourneyScale === 'K_TO_L' ? DEFAULT_SLABS_K_L : DEFAULT_SLABS_L_CR;

        const newT = {
            _id: 'tourney_' + Date.now(),
            name: newTourneyName.trim(),
            status: 'upcoming',
            biddingState: 'stopped',
            auctionType: 'owner_driven',
            squadSizeLimit: squadLimit,
            budgetScale: newTourneyScale,
            bidIncrementRules: defaultRules,
            logo: newTourneyLogo.trim(),
            createdBy: user?._id || user?.id || ''
        };
        try {
            await apiFetch('/api/tournaments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newT)
            });
        } catch { }

        setTournaments(prev => [newT, ...prev]);
        setSelectedTournament(newT);
        setNewTourneyName('');
        setNewTourneySquadLimit('25');
        setNewTourneyLogo('');
        setCreateTourneyModalVisible(false);
        toast.success('Tournament Created', `"${newT.name}" (${newTourneyScale === 'K_TO_L' ? 'K → L' : 'L → Cr'} Scale) • Limit: ${squadLimit}`);
    };

    const handleSaveProfile = async () => {
        const uid = user?._id || user?.id;
        if (!uid) return;
        setIsSavingProfile(true);
        try {
            const res = await apiFetch('/api/auth/profile', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: uid,
                    name: profileName.trim(),
                    organizationName: profileOrg.trim(),
                    phone: profilePhone.trim()
                })
            });
            const data = await res.json();
            if (res.ok) {
                toast.success('Profile Updated', 'Your profile details have been saved.');
                onUpdateUser?.(data.user || { name: profileName.trim(), organizationName: profileOrg.trim(), phone: profilePhone.trim() });
            } else {
                toast.error('Update Failed', data.message || 'Could not update profile');
            }
        } catch {
            toast.error('Network Error', 'Failed to update profile');
        } finally {
            setIsSavingProfile(false);
        }
    };

    const handleUpdatePassword = async () => {
        const uid = user?._id || user?.id;
        if (!uid) return;
        if (!profileCurrentPassword) {
            toast.warning('Required', 'Please enter your current password.');
            return;
        }
        if (!profileNewPassword || profileNewPassword.length < 4) {
            toast.warning('Invalid', 'New password must be at least 4 characters long.');
            return;
        }
        if (profileNewPassword !== profileConfirmPassword) {
            toast.warning('Mismatch', 'New password and confirmation do not match.');
            return;
        }

        setIsUpdatingPassword(true);
        try {
            const res = await apiFetch('/api/auth/change-password', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: uid,
                    currentPassword: profileCurrentPassword.trim(),
                    newPassword: profileNewPassword.trim()
                })
            });
            const data = await res.json();
            if (res.ok) {
                toast.success('Password Updated', 'Your password has been changed successfully.');
                setProfileCurrentPassword('');
                setProfileNewPassword('');
                setProfileConfirmPassword('');
            } else {
                toast.error('Failed', data.message || 'Could not change password.');
            }
        } catch {
            toast.error('Error', 'Failed to update password');
        } finally {
            setIsUpdatingPassword(false);
        }
    };

    const handleToggleTournamentStatus = async (t: any) => {
        let newStatus = 'active';
        if (t.status === 'active' || t.status === 'live') {
            newStatus = 'completed';
        } else if (t.status === 'completed') {
            newStatus = 'inactive';
        } else {
            newStatus = 'active';
        }

        try {
            await apiFetch(`/api/tournaments/${t._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus })
            });
        } catch { }
        setTournaments(prev => prev.map(item => item._id === t._id ? { ...item, status: newStatus } : item));
        if (selectedTournament?._id === t._id) {
            setSelectedTournament((prev: any) => ({ ...prev, status: newStatus }));
        }
        toast.info('Status Updated', `${t.name} is now ${newStatus.toUpperCase()}`);
    };

    const handleDeleteTournament = (tournamentId: string, name: string) => {
        Alert.alert(
            'Delete Tournament',
            `Are you sure you want to permanently delete "${name}"?\n\nThis will remove all associated teams, players, credentials, and slots.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete Permanently',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await apiFetch(`/api/tournaments/${tournamentId}`, { method: 'DELETE' });
                            setTournaments(prev => prev.filter(t => t._id !== tournamentId));
                            if (selectedTournament?._id === tournamentId) {
                                setSelectedTournament(null);
                            }
                            toast.success('Deleted', `"${name}" deleted permanently.`);
                        } catch (e: any) {
                            toast.error('Delete Failed', e.message || 'Failed to delete tournament');
                        }
                    }
                }
            ]
        );
    };

    const handleOpenEditTournament = (t: any) => {
        if (!t) return;
        setEditingTourney(t);
        setEditTourneyName(t.name || '');
        setEditTourneySquadLimit(String(t.squadSizeLimit || 25));
        setEditTourneyCityLimit(t.maxPlayersPerCity ? String(t.maxPlayersPerCity) : '');

        const scale = t.budgetScale === 'K_TO_L' ? 'K_TO_L' : 'L_TO_CR';
        setEditTourneyScale(scale);
        setEditTourneyAuctionType(t.auctionType === 'admin_driven' ? 'admin_driven' : 'owner_driven');

        let dateStr = '';
        if (t.startDate) {
            try {
                const d = new Date(t.startDate);
                dateStr = isNaN(d.getTime()) ? String(t.startDate) : d.toISOString().split('T')[0];
            } catch {
                dateStr = String(t.startDate);
            }
        }
        setEditTourneyStartDate(dateStr);
        setEditTourneyTime(t.time || '');
        setEditTourneyLogo(t.logo || t.image || '');

        const defaultSlabs = scale === 'K_TO_L' ? DEFAULT_SLABS_K_L : DEFAULT_SLABS_L_CR;
        const defUnit = scale === 'K_TO_L' ? 'K' : 'L';
        const allowedUnits: ('K' | 'L' | 'Cr')[] = scale === 'K_TO_L' ? ['K', 'L'] : ['L', 'Cr'];
        const slabs = (t.bidIncrementRules && t.bidIncrementRules.length > 0)
            ? t.bidIncrementRules.map((r: any, i: number, arr: any[]) => {
                const prevUpTo = i > 0 ? (Number(arr[i - 1].upTo) || 0) : 0;
                let fUnit = r.fromUnit || r.rangeUnit || defUnit;
                let tUnit = r.toUnit || r.rangeUnit || defUnit;
                let iUnit = r.incrementUnit || defUnit;
                if (!allowedUnits.includes(fUnit)) fUnit = defUnit;
                if (!allowedUnits.includes(tUnit)) tUnit = defUnit;
                if (!allowedUnits.includes(iUnit)) iUnit = defUnit;
                return {
                    from: r.from !== undefined ? Number(r.from) : prevUpTo,
                    fromUnit: fUnit,
                    upTo: Number(r.upTo) || 100,
                    toUnit: tUnit,
                    rangeUnit: tUnit,
                    increment: Number(r.increment) || (scale === 'K_TO_L' ? 5 : 10),
                    incrementUnit: iUnit,
                    label: r.label || defaultSlabs[i]?.label || ''
                };
            })
            : defaultSlabs;
        setEditTourneyBidRules(slabs);
        setEditTourneyModalVisible(true);
    };

    const handleSwitchEditScale = (newScale: 'L_TO_CR' | 'K_TO_L') => {
        setEditTourneyScale(newScale);
        const defaultSlabs = newScale === 'K_TO_L' ? DEFAULT_SLABS_K_L : DEFAULT_SLABS_L_CR;
        const defUnit = newScale === 'K_TO_L' ? 'K' : 'L';
        const allowedUnits: ('K' | 'L' | 'Cr')[] = newScale === 'K_TO_L' ? ['K', 'L'] : ['L', 'Cr'];
        setEditTourneyBidRules(prev => prev.map((r, i) => {
            let fUnit = r.fromUnit || defUnit;
            let tUnit = r.toUnit || defUnit;
            let iUnit = r.incrementUnit || defUnit;
            if (!allowedUnits.includes(fUnit)) fUnit = defUnit;
            if (!allowedUnits.includes(tUnit)) tUnit = defUnit;
            if (!allowedUnits.includes(iUnit)) iUnit = defUnit;
            return {
                ...r,
                fromUnit: fUnit,
                toUnit: tUnit,
                rangeUnit: tUnit,
                incrementUnit: iUnit,
                label: defaultSlabs[i]?.label || ''
            };
        }));
    };

    const handleAddEditSlab = () => {
        setEditTourneyBidRules(prev => {
            const last = prev[prev.length - 1];
            const defUnit = editTourneyScale === 'K_TO_L' ? 'K' : 'L';
            const allowedUnits: ('K' | 'L' | 'Cr')[] = editTourneyScale === 'K_TO_L' ? ['K', 'L'] : ['L', 'Cr'];
            const lastFrom = last ? Number(last.from) || 0 : 0;
            const lastUpTo = (last && Number(last.upTo) < 999999) ? Number(last.upTo) : (lastFrom + 5);
            const newFrom = lastUpTo;
            const newUpTo = newFrom * 2 || 10;
            const newInc = last ? (Number(last.increment) * 2 || 20) : 10;
            let fUnit = last?.toUnit || defUnit;
            let tUnit = last?.toUnit || defUnit;
            let iUnit = last?.incrementUnit || defUnit;
            if (!allowedUnits.includes(fUnit as any)) fUnit = defUnit;
            if (!allowedUnits.includes(tUnit as any)) tUnit = defUnit;
            if (!allowedUnits.includes(iUnit as any)) iUnit = defUnit;

            return [...prev, {
                from: newFrom,
                fromUnit: fUnit,
                upTo: newUpTo,
                toUnit: tUnit,
                rangeUnit: tUnit,
                increment: newInc,
                incrementUnit: iUnit,
                label: `₹${newFrom} ${fUnit} - ₹${newUpTo} ${tUnit}`
            }];
        });
    };

    const handleRemoveEditSlab = (idx: number) => {
        if (editTourneyBidRules.length <= 1) {
            toast.warning('Required', 'At least one slab rule is required.');
            return;
        }
        setEditTourneyBidRules(prev => prev.filter((_, i) => i !== idx));
    };

    const handleUpdateEditSlab = (idx: number, field: string, value: any) => {
        setEditTourneyBidRules(prev => {
            const next = [...prev];
            next[idx] = { ...next[idx], [field]: value };
            if (field === 'toUnit') {
                next[idx].rangeUnit = value;
            }
            return next;
        });
    };

    const handleResetEditSlabs = () => {
        const defaultSlabs = editTourneyScale === 'K_TO_L' ? DEFAULT_SLABS_K_L : DEFAULT_SLABS_L_CR;
        setEditTourneyBidRules(defaultSlabs);
    };

    const handleOpenCreateTournamentModal = () => {
        setEditingTourney(null);
        setEditTourneyName('');
        setEditTourneySquadLimit('25');
        setEditTourneyScale('L_TO_CR');
        setEditTourneyAuctionType('owner_driven');
        setEditTourneyStartDate('');
        setEditTourneyTime('');
        setEditTourneyLogo('');
        setEditTourneyBidRules(DEFAULT_SLABS_L_CR);
        setEditTourneyModalVisible(true);
    };

    const handleSaveEditTournament = async () => {
        if (!editTourneyName.trim()) {
            toast.warning('Required Field', 'Tournament name is required.');
            return;
        }
        setSavingTourney(true);
        try {
            const defUnit = editTourneyScale === 'K_TO_L' ? 'K' : 'L';
            const allowedUnits: ('K' | 'L' | 'Cr')[] = editTourneyScale === 'K_TO_L' ? ['K', 'L'] : ['L', 'Cr'];
            const squadCap = parseInt(editTourneySquadLimit) || 25;
            const rawCityLim = editTourneyCityLimit.trim() ? parseInt(editTourneyCityLimit.trim(), 10) : null;
            if (rawCityLim !== null && (isNaN(rawCityLim) || rawCityLim < 1 || rawCityLim > squadCap)) {
                toast.warning('Invalid City Limit', `Per-City limit must be between 1 and ${squadCap}.`);
                setSavingTourney(false);
                return;
            }
            const payload = {
                name: editTourneyName.trim(),
                startDate: editTourneyStartDate.trim() || null,
                time: editTourneyTime.trim() || null,
                squadSizeLimit: squadCap,
                maxPlayersPerCity: rawCityLim,
                budgetScale: editTourneyScale,
                auctionType: editTourneyAuctionType,
                logo: editTourneyLogo.trim(),
                bidIncrementRules: editTourneyBidRules.map((s, i, arr) => {
                    const prevUpTo = i > 0 ? (Number(arr[i - 1].upTo) || 0) : 0;
                    let fUnit = s.fromUnit || s.rangeUnit || defUnit;
                    let tUnit = s.toUnit || s.rangeUnit || defUnit;
                    let iUnit = s.incrementUnit || defUnit;
                    if (!allowedUnits.includes(fUnit)) fUnit = defUnit;
                    if (!allowedUnits.includes(tUnit)) tUnit = defUnit;
                    if (!allowedUnits.includes(iUnit)) iUnit = defUnit;
                    return {
                        from: s.from !== undefined ? Number(s.from) : prevUpTo,
                        fromUnit: fUnit,
                        upTo: Number(s.upTo) || 100,
                        toUnit: tUnit,
                        rangeUnit: tUnit,
                        increment: Number(s.increment) || (editTourneyScale === 'K_TO_L' ? 5 : 10),
                        incrementUnit: iUnit,
                        label: s.label || ''
                    };
                })
            };

            if (!editingTourney) {
                const newT = {
                    _id: 'tourney_' + Date.now(),
                    ...payload,
                    status: 'upcoming',
                    biddingState: 'stopped',
                    createdBy: user?._id || user?.id || ''
                };
                const res = await apiFetch('/api/tournaments', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newT)
                });
                const createdData = res.ok ? await res.json().catch(() => newT) : newT;
                const finalT = createdData?._id ? createdData : newT;
                setTournaments(prev => [finalT, ...prev]);
                setSelectedTournament(finalT);
                setEditTourneyModalVisible(false);
                toast.success('Tournament Created', `"${finalT.name}" created successfully!`);
            } else {
                const res = await apiFetch(`/api/tournaments/${editingTourney._id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                if (res.ok) {
                    const updatedObj = { ...editingTourney, ...payload };
                    setTournaments(prev => prev.map(item => item._id === editingTourney._id ? updatedObj : item));
                    if (selectedTournament?._id === editingTourney._id) {
                        setSelectedTournament(updatedObj);
                    }
                    setEditTourneyModalVisible(false);
                    toast.success('Updated', 'Tournament updated successfully!');
                } else {
                    const errData = await res.json().catch(() => ({}));
                    toast.error('Update Error', errData.message || 'Failed to save tournament.');
                }
            }
        } catch (err: any) {
            toast.error('Network Error', err.message || 'Failed to save tournament.');
        } finally {
            setSavingTourney(false);
        }
    };

    // --- TEAMS HANDLERS ---
    const handleCreateTeam = async () => {
        if (!newTeamName.trim() || !newTeamShort.trim() || !selectedTournament?._id) {
            toast.warning('Required Fields', 'Team Name and Short Code are required.');
            return;
        }
        const budget = Number(newTeamBudget) || 100;
        const capPrice = isOwnerCaptain ? (Number(captainPrice) || 0) : 0;
        const capSpentInLarge = Number((capPrice / 100).toFixed(2));
        const newTm = {
            _id: 'tm_' + Date.now(),
            tournamentId: selectedTournament._id,
            name: newTeamName.trim(),
            shortName: newTeamShort.trim().toUpperCase(),
            budget,
            spent: capSpentInLarge,
            isOwnerCaptain,
            captainName: isOwnerCaptain ? (captainName.trim() || undefined) : undefined,
            captainPhoto: isOwnerCaptain ? captainPhoto.trim() : undefined,
            captainPrice: capPrice,
            logo: newTeamLogo.trim()
        };
        let createdTeam = newTm;
        try {
            const res = await apiFetch('/api/teams', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newTm)
            });
            if (res.ok) {
                createdTeam = await res.json();
            }
        } catch { }
        setTeams(prev => [...prev, createdTeam]);
        setNewTeamName('');
        setNewTeamShort('');
        setNewTeamLogo('');
        setIsOwnerCaptain(false);
        setCaptainName('');
        setCaptainPhoto('');
        toast.success('Team Added', `"${newTm.name}" registered • Purse: ₹${budget} ${largeUnit}`);
    };

    const handleDeleteTeam = async (id: string, name: string) => {
        Alert.alert('Delete Team', `Remove ${name} from this tournament?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await apiFetch(`/api/teams/${id}`, { method: 'DELETE' });
                        toast.success('Team Deleted', `Removed ${name}`);
                    } catch { }
                    setTeams(prev => prev.filter(t => t._id !== id));
                }
            }
        ]);
    };

    const handleOpenSquadModal = (team: any) => {
        setViewingSquadTeam(team);
        setSquadModalVisible(true);
    };

    const handleReleasePlayerToPending = (player: any, team: any) => {
        if (!player || !team || !selectedTournament?._id) return;
        const soldAmt = player.soldPrice || player.sold_price || player.currentBid || player.basePrice || 0;
        const formattedPrice = formatPrice(soldAmt);
        Alert.alert(
            'Release Player',
            `Remove "${player.name}" from ${team.name} and return to Unsold pool without an exchange?\n\nPurse ${formattedPrice} will be refunded to ${team.name}.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Release to Unsold',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const res = await apiFetch(`/api/players/${player._id}/release-to-pending`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    tournamentId: selectedTournament._id,
                                    teamId: team._id,
                                    targetStatus: 'unsold'
                                })
                            });
                            if (!res.ok) {
                                const errData = await res.json().catch(() => ({}));
                                throw new Error(errData.message || 'Failed to release player');
                            }
                            toast.success('Player Released', `Removed ${player.name} and returned to Unsold pool.`);
                            fetchTournamentDetails(selectedTournament._id);
                        } catch (err: any) {
                            console.error('Error releasing player:', err);
                            toast.error('Error', err.message || 'Failed to release player.');
                        }
                    }
                }
            ]
        );
    };

    const handleOpenDirectSell = (player: any) => {
        setDirectSellPlayer(player);
        setDirectSellPrice(String(player.basePrice || player.base_price || 20));
        setDirectSellTeamId(teams[0]?._id || '');
        setDirectSellModalVisible(true);
    };

    const handleConfirmDirectSell = async () => {
        if (!directSellPlayer || !directSellTeamId || !selectedTournament?._id) return;
        const priceNum = Number(directSellPrice);
        if (isNaN(priceNum) || priceNum < 0) {
            Alert.alert('Invalid Price', 'Please enter a valid price.');
            return;
        }
        const team = teams.find(t => t._id === directSellTeamId);
        if (!team) {
            Alert.alert('Team Required', 'Please select a destination team.');
            return;
        }

        const remainingBudget = Number(((Number(team.budget) || 100) - (Number(team.spent) || 0)).toFixed(2));
        const priceInLarge = Number((priceNum / 100).toFixed(2));
        if (priceInLarge > remainingBudget) {
            Alert.alert('Insufficient Purse', `${team.name} only has ₹${remainingBudget} ${largeUnit} remaining in purse, but price requires ₹${priceInLarge} ${largeUnit}.`);
            return;
        }

        setSavingDirectSell(true);
        try {
            const res = await apiFetch(`/api/players/${directSellPlayer._id}/manual-assign`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tournamentId: selectedTournament._id,
                    teamId: directSellTeamId,
                    soldPrice: priceNum
                })
            });
            if (res.ok) {
                toast.success('Player Sold', `Successfully sold "${directSellPlayer.name}" to ${team.name} for ${formatPrice(priceNum)}!`);
                setDirectSellModalVisible(false);
                setDirectSellPlayer(null);
                fetchTournamentDetails(selectedTournament._id);
            } else {
                const data = await res.json().catch(() => ({}));
                Alert.alert('Error', data.message || 'Failed to sell player.');
            }
        } catch (err: any) {
            console.error('Direct sell error:', err);
            Alert.alert('Error', err.message || 'Failed to sell player.');
        } finally {
            setSavingDirectSell(false);
        }
    };

    // --- PLAYERS HANDLERS ---
    const handleCreatePlayer = async () => {
        if (!newPlayerName.trim() || !selectedTournament?._id) {
            toast.warning('Required Field', 'Please enter player name.');
            return;
        }
        const newP = {
            _id: 'pl_' + Date.now(),
            tournamentId: selectedTournament._id,
            name: newPlayerName.trim(),
            category: newPlayerCategory,
            basePrice: Number(newPlayerBase) || 20,
            image: newPlayerImage.trim(),
            status: 'pending'
        };
        let createdPlayer = newP;
        try {
            const res = await apiFetch('/api/players', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newP)
            });
            if (res.ok) {
                createdPlayer = await res.json();
            }
        } catch { }
        setPlayers(prev => [...prev, createdPlayer]);
        setNewPlayerName('');
        setNewPlayerImage('');
        toast.success('Player Added', `${newP.name} added to ${selectedTournament.name}`);
    };

    const handleDeletePlayer = async (id: string, name: string) => {
        Alert.alert('Delete Player', `Remove ${name} from this tournament?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await apiFetch(`/api/players/${id}`, { method: 'DELETE' });
                        if (selectedTournament?._id) fetchTournamentDetails(selectedTournament._id);
                        toast.success('Player Removed', `Removed ${name}`);
                    } catch { }
                    setPlayers(prev => prev.filter(p => p._id !== id));
                }
            }
        ]);
    };

    const handleMoveInjuredToUnsold = async (player: any) => {
        if (!selectedTournament?._id || !player?._id) return;
        Alert.alert(
            'Move to Unsold Pool',
            `Move "${player.name}" from Injured to Unsold pool for re-auction?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Move to Unsold',
                    style: 'default',
                    onPress: async () => {
                        try {
                            const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/players/${player._id}/move-injured-to-unsold`, {
                                method: 'POST'
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.message || 'Failed to move player');

                            toast.success('Moved to Unsold', `"${player.name}" is now in the unsold pool.`);
                            fetchTournamentDetails(selectedTournament._id);
                        } catch (err: any) {
                            toast.error('Error', err.message || 'Failed to move player');
                        }
                    }
                }
            ]
        );
    };

    const handleOpenEditPlayer = (p: any) => {
        setEditingPlayer(p);
        setEditPlayerName(p.name || '');
        setEditPlayerCategory(p.category || 'Batsman');
        setEditPlayerBattingStyle(p.battingStyle || 'Right-Hand Bat');
        setEditPlayerBowlingStyle(p.bowlingStyle || 'Right-Arm Medium');
        setEditPlayerBasePrice(String(p.basePrice ?? 20));
        setEditPlayerAge(p.age ? String(p.age) : '');
        setEditPlayerCity(p.city || p.stats?.city || '');
        setEditPlayerCricHeroes(p.cricHeroesProfileUrl || '');
        setEditPlayerImage(p.image || '');
        setEditPlayerMatches(String(p.stats?.matches ?? 0));
        setEditPlayerRuns(String(p.stats?.runs ?? 0));
        setEditPlayerWickets(String(p.stats?.wickets ?? 0));
        setEditPlayerEconomy(String(p.stats?.economy ?? p.economy ?? ''));
        setEditPlayerModalVisible(true);
    };

    const handleSaveEditPlayer = async () => {
        if (!editingPlayer || !editPlayerName.trim()) {
            toast.warning('Required Field', 'Player name is required');
            return;
        }

        setSavingPlayer(true);
        try {
            const payload: any = {
                name: editPlayerName.trim(),
                category: editPlayerCategory,
                battingStyle: editPlayerBattingStyle,
                bowlingStyle: editPlayerBowlingStyle,
                basePrice: Number(editPlayerBasePrice) || 0,
                age: editPlayerAge ? Number(editPlayerAge) : undefined,
                city: editPlayerCity.trim(),
                cricHeroesProfileUrl: editPlayerCricHeroes.trim(),
                image: editPlayerImage.trim(),
                stats: {
                    matches: Number(editPlayerMatches) || 0,
                    runs: Number(editPlayerRuns) || 0,
                    wickets: Number(editPlayerWickets) || 0,
                    economy: editPlayerEconomy.trim(),
                    city: editPlayerCity.trim()
                }
            };

            if (editingPlayer.isCaptain) {
                payload.isCaptain = true;
                payload.soldPrice = payload.basePrice;
            }

            const res = await apiFetch(`/api/players/${editingPlayer._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const updated = await res.json();
                setPlayers(prev => prev.map(p => p._id === editingPlayer._id ? { ...p, ...updated, image: updated.image ?? editPlayerImage.trim() } : p));
                setEditPlayerModalVisible(false);
                toast.success('Updated', `Player "${editPlayerName}" updated successfully`);
                if (selectedTournament?._id) {
                    fetchTournamentDetails(selectedTournament._id);
                }
            } else {
                const errData = await res.json().catch(() => ({}));
                toast.error('Update Error', errData?.message || 'Failed to update player');
            }
        } catch (err: any) {
            toast.error('Network Error', err?.message || 'Error while updating player');
        } finally {
            setSavingPlayer(false);
        }
    };

    // --- SLOTS HANDLERS ---
    const handleStartEditSlot = (slot: any) => {
        if (!slot || slot.isDefaultUnsold || slot.slotType === 'unsold') return;
        setEditingSlot(slot);
        setNewSlotName(slot.name || '');
        setNewSlotRole(slot.role || 'Batsman');
        setNewSlotBasePrice(String(slot.basePrice ?? (isKtoL ? '20' : '100')));
    };

    const handleCancelEditSlot = () => {
        setEditingSlot(null);
        setNewSlotName('');
        setNewSlotRole('Batsman');
        setNewSlotBasePrice(isKtoL ? '20' : '100');
    };

    const handleSaveSlot = async () => {
        if (!newSlotName.trim()) {
            toast.warning('Required Field', 'Slot name is required');
            return;
        }
        if (!selectedTournament?._id) return;

        setSavingSlot(true);
        try {
            const parsedBasePrice = parseSmartBasePrice(newSlotBasePrice, selectedTournament?.budgetScale || 'L_TO_CR');
            const finalSlotBase = parsedBasePrice !== null ? parsedBasePrice : (isKtoL ? 20 : 100);

            if (editingSlot) {
                const payload = {
                    name: newSlotName.trim(),
                    role: newSlotRole,
                    basePrice: finalSlotBase
                };

                const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots/${editingSlot._id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                if (res.ok) {
                    const data = await res.json();
                    const updated = data.slot;
                    setSlots(prev => prev.map(s => (s._id === editingSlot._id ? updated : s)));
                    setSelectedSlot((prevSel: any) => (prevSel?._id === editingSlot._id ? updated : prevSel));
                    setPlayers(prev => prev.map(p => (
                        p.slotId === editingSlot._id && p.status === 'pending'
                            ? { ...p, basePrice: updated.basePrice, currentBid: updated.basePrice }
                            : p
                    )));
                    handleCancelEditSlot();
                    toast.success('Slot Updated', `"${updated.name}" updated • Base ₹${updated.basePrice} ${smallUnit}`);
                } else {
                    toast.error('Error', 'Failed to update slot');
                }
            } else {
                const payload = {
                    name: newSlotName.trim(),
                    role: newSlotRole,
                    basePrice: finalSlotBase,
                    order: slots.length + 1
                };

                const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                if (res.ok) {
                    const data = await res.json();
                    const created = data.slot;
                    setSlots(prev => [...prev, created]);
                    setSelectedSlot(created);
                    setNewSlotName('');
                    toast.success('Slot Created', `"${created.name}" created • Base ₹${created.basePrice} ${smallUnit}`);
                } else {
                    toast.error('Error', 'Failed to create slot');
                }
            }
        } catch {
            toast.error('Network Error', editingSlot ? 'Failed to update slot' : 'Failed to create slot');
        } finally {
            setSavingSlot(false);
        }
    };

    const handleDeleteSlot = async (slotId: string, slotName: string) => {
        Alert.alert(
            'Delete Slot',
            `Delete slot "${slotName}"? Assigned players will keep their base price but become unslotted.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await apiFetch(`/api/tournaments/${selectedTournament._id}/slots/${slotId}`, {
                                method: 'DELETE'
                            });
                            if (editingSlot?._id === slotId) handleCancelEditSlot();
                            setSlots(prev => {
                                const remaining = prev.filter(s => s._id !== slotId);
                                setSelectedSlot((prevSel: any) => (prevSel?._id === slotId ? (remaining[0] || null) : prevSel));
                                return remaining;
                            });
                            setPlayers(prev => prev.map(p => (p.slotId === slotId ? { ...p, slotId: null } : p)));
                            toast.success('Slot Deleted', `Removed "${slotName}"`);
                        } catch {
                            toast.error('Error', 'Failed to delete slot');
                        }
                    }
                }
            ]
        );
    };

    const handleShiftPlayerToSlot = async (player: any, slot: any) => {
        if (!slot) {
            toast.warning('Select Slot', 'Please select a target slot first.');
            return;
        }
        try {
            const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots/${slot._id}/assign-players`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ playerIds: [player._id] })
            });

            if (res.ok) {
                const isUnsoldSlot = slot.isDefaultUnsold || slot.slotType === 'unsold' || slot.basePrice == null;
                setPlayers(prev => prev.map(p => {
                    if (p._id === player._id) {
                        return isUnsoldSlot
                            ? { ...p, slotId: slot._id }
                            : { ...p, slotId: slot._id, basePrice: slot.basePrice, currentBid: slot.basePrice };
                    }
                    return p;
                }));
                toast.success(
                    'Player Shifted',
                    isUnsoldSlot
                        ? `"${player.name}" assigned to "${slot.name}" (Retains player's ₹${player.basePrice} ${smallUnit})`
                        : `"${player.name}" assigned to "${slot.name}" (Base ₹${slot.basePrice} ${smallUnit})`
                );
            } else {
                toast.error('Error', 'Failed to assign player to slot');
            }
        } catch {
            toast.error('Network Error', 'Error while assigning player');
        }
    };

    const handleRemovePlayerFromSlot = async (player: any) => {
        try {
            const res = await apiFetch(`/api/players/${player._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slotId: null, basePrice: 0, currentBid: 0 })
            });

            if (res.ok) {
                setPlayers(prev => prev.map(p => p._id === player._id ? { ...p, slotId: null, basePrice: 0, currentBid: 0 } : p));
                toast.info('Unslotted', `Removed "${player.name}" from slot (Base Price reset to 0).`);
            } else {
                toast.error('Error', 'Failed to unslot player');
            }
        } catch {
            toast.error('Network Error', 'Error while removing player');
        }
    };

    const handleReopenUnsoldPlayers = async () => {
        if (!selectedTournament?._id) return;
        Alert.alert(
            'Re-Auction Unsold Players',
            'Bring all unsold players into the designated Re-Auction slot so teams can bid on them again?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Bring to Re-Auction',
                    onPress: async () => {
                        try {
                            const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots/reopen-unsold`, {
                                method: 'POST'
                            });
                            if (res.ok) {
                                toast.success('Re-Auction Ready', 'Unsold players brought to re-auction slot!');
                                fetchTournamentDetails(selectedTournament._id);
                            } else {
                                toast.info('Notice', 'No unsold players or default re-auction slot ready.');
                            }
                        } catch {
                            toast.error('Network Error', 'Failed while processing re-auction.');
                        }
                    }
                }
            ]
        );
    };

    // --- CREDENTIALS HANDLERS ---
    const handleTogglePassword = (userId: string) => {
        setShowPasswords(prev => ({ ...prev, [userId]: !prev[userId] }));
    };

    const handleCopyDetails = async (label: string, text: string, key: string) => {
        try {
            await Clipboard.setStringAsync(text);
        } catch (err) {
            console.warn('Clipboard copy failed:', err);
        }
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 3000);
        toast.success(
            `${label} Copied!`,
            text,
            {
                actionLabel: 'Share',
                onAction: () => {
                    const shareTitle = selectedTournament?.name ? `${selectedTournament.name} — ${label}` : label;
                    Share.share({ title: shareTitle, message: `${shareTitle}:\n${text}` }).catch(() => { });
                }
            }
        );
    };

    const handleOpenHub = (tournament: any) => {
        setSelectedTournament(tournament);
        setHubModalVisible(true);
    };

    // Filtered lists
    const filteredTournaments = tournaments.filter(t => {
        if (tourneyFilter === 'ALL') return true;
        if (tourneyFilter === 'LIVE') return t.status === 'live' || t.status === 'active';
        if (tourneyFilter === 'UPCOMING') return t.status === 'upcoming' || t.status === 'inactive';
        if (tourneyFilter === 'COMPLETED') return t.status === 'completed';
        return true;
    });

    const liveCount = tournaments.filter(t => t.status === 'live' || t.status === 'active').length;

    // Retained Captains derived for Players Tab
    const retainedCaptains = (teams || [])
        .filter(t => t.isOwnerCaptain)
        .map(t => {
            const alreadyInPlayers = players.find(
                p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) && (p.soldToTeamId === t._id || p.soldToTeamId === t.id)
            );
            if (alreadyInPlayers) return null;
            const ownerCred = (credentialsList || []).find(
                c => (c.teamId === t._id || c.teamId === t.id || c.team_id === t._id || c.team_id === t.id) && c.role === 'team_owner'
            );
            const capPhoto = t.captainPhoto || t.captain_photo || ownerCred?.captainPhoto || ownerCred?.captain_photo || '';
            const capName = t.captainName || t.captain_name || ownerCred?.captainName || ownerCred?.captain_name || `${t.name} Captain`;
            return {
                _id: `owner_cap_${t._id}`,
                name: capName,
                image: capPhoto,
                category: 'Captain (All-Rounder)',
                battingStyle: 'Right-Hand Bat',
                bowlingStyle: 'Right-Arm Medium',
                basePrice: t.captainPrice || (isKtoL ? 3 : 15),
                soldPrice: t.captainPrice || (isKtoL ? 3 : 15),
                status: 'retained',
                isCaptain: true,
                isDirectOwnerCaptain: true,
                soldToTeamId: t._id,
                soldToTeamName: t.name,
                teamCode: t.shortName,
                teamLogo: t.logo || (t as any).team_logo || ''
            };
        })
        .filter(Boolean);

    const allDisplayPlayers = [...retainedCaptains, ...players];

    const pendingPlayersCount = allDisplayPlayers.filter(p => !p.isCaptain && p.status !== 'sold' && p.status !== 'unsold' && p.status !== 'injured').length;
    const soldPlayersCount = allDisplayPlayers.filter(p => p.status === 'sold' || p.isCaptain).length;
    const unsoldPlayersCount = players.filter(p => p.status === 'unsold').length;
    const injuredPlayersCount = players.filter(p => p.status === 'injured').length;

    const filteredPlayers = sortPlayersPool(allDisplayPlayers.filter(p => {
        if (playerSearchQuery.trim()) {
            const q = playerSearchQuery.toLowerCase().trim();
            const matchedTeam = p.soldToTeamId ? teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId) : null;
            const teamName = p.soldToTeamName || matchedTeam?.name || '';
            const teamShort = matchedTeam?.shortName || '';
            const slotName = p.slotId ? (slots.find(s => s._id === p.slotId)?.name || '') : '';
            const searchableText = [
                p.name,
                p.category,
                p.city,
                p.stats?.city,
                p.battingStyle,
                p.bowlingStyle,
                p.mobile,
                p.age,
                p.status,
                p.isCaptain ? 'captain' : '',
                teamName,
                teamShort,
                slotName,
                p.basePrice,
                p.soldPrice,
                p.currentBid,
                p.stats?.matches,
                p.stats?.runs,
                p.stats?.wickets,
                p.stats?.economy,
                p.cricHeroesProfileUrl
            ].filter(v => v !== undefined && v !== null && v !== '').join(' ').toLowerCase();
            if (!searchableText.includes(q)) return false;
        }
        if (playerRoleFilter !== 'ALL' && p.category !== playerRoleFilter) return false;
        if (playerStatusFilter !== 'ALL') {
            if (playerStatusFilter === 'Sold' && p.status !== 'sold' && !p.isCaptain) return false;
            if (playerStatusFilter === 'Unsold' && p.status !== 'unsold') return false;
            if (playerStatusFilter === 'Injured' && p.status !== 'injured') return false;
            if ((playerStatusFilter === 'Pending' || playerStatusFilter === 'Available') && (p.status === 'sold' || p.status === 'unsold' || p.status === 'injured' || p.isCaptain)) return false;
        }
        return true;
    }), playerSortBy);

    // For Slots Tab
    const assignedPlayersInSelectedSlot = selectedSlot ? sortSlotPlayers(players.filter(p => p.slotId === selectedSlot._id)) : [];
    const pendingUnslottedPlayers = players.filter(p => {
        if (p.slotId) return false;
        if (p.isCaptain) return false;
        if (slotRoleFilter !== 'ALL' && p.category !== slotRoleFilter) return false;
        if (slotSearchQuery.trim() && !p.name.toLowerCase().includes(slotSearchQuery.toLowerCase().trim())) return false;
        return true;
    });

    const handleReorderSlotsMobile = async (fromIdx: number, toIdx: number) => {
        if (!selectedTournament?._id) return;
        const customSlotsList = slots.filter(s => !s.isDefaultUnsold && s.slotType !== 'unsold');
        if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= customSlotsList.length) return;
        const reordered = [...customSlotsList];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        const orderedIds = reordered.map(s => s._id);
        const unsoldSlotsList = slots.filter(s => s.isDefaultUnsold || s.slotType === 'unsold');
        setSlots([
            ...reordered.map((s, idx) => ({ ...s, order: idx + 1 })),
            ...unsoldSlotsList.map(s => ({ ...s, order: 999 }))
        ]);
        try {
            const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots/reorder`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slotIds: orderedIds })
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.message || 'Could not save slots order');
            }
            toast.success('Order Saved', 'Slots order updated.');
        } catch (err: any) {
            toast.error('Reorder Failed', err.message || 'Could not save slots order');
            fetchTournamentDetails(selectedTournament._id);
        }
    };

    const handleReorderSlotPlayersMobile = async (fromIdx: number, toIdx: number) => {
        if (!selectedSlot || !selectedTournament?._id) return;
        if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= assignedPlayersInSelectedSlot.length) return;
        const reordered = [...assignedPlayersInSelectedSlot];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        const orderedIds = reordered.map(p => p._id);
        const orderMap = new Map(orderedIds.map((pid, idx) => [pid, idx]));
        setPlayers(prev => prev.map(p => (orderMap.has(p._id) ? { ...p, stats: { ...(p.stats || {}), slotOrder: orderMap.get(p._id) } } : p)));
        try {
            const res = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots/${selectedSlot._id}/reorder`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ playerIds: orderedIds })
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.message || 'Could not save slot order');
            }
            toast.success('Order Saved', 'Slot player position updated.');
        } catch (err: any) {
            toast.error('Reorder Failed', err.message || 'Could not save slot order');
            fetchTournamentDetails(selectedTournament._id);
        }
    };

    const handleReorderTeamRosterMobile = async (squadList: any[], fromIdx: number, toIdx: number) => {
        if (!viewingSquadTeam) return;
        if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= squadList.length) return;
        const reordered = [...squadList];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        const orderedIds = reordered.map(p => p._id);
        const orderMap = new Map(orderedIds.map((pid, idx) => [pid, idx]));
        const targetTeamId = viewingSquadTeam._id || viewingSquadTeam.id;
        setPlayers(prev => prev.map(p => (orderMap.has(p._id) ? { ...p, stats: { ...(p.stats || {}), teamOrder: orderMap.get(p._id) } } : p)));
        setTeams(prev => prev.map(t => ((t._id === targetTeamId || t.id === targetTeamId) ? { ...t, players: orderedIds } : t)));
        setViewingSquadTeam((prev: any) => prev ? { ...prev, players: orderedIds } : prev);
        try {
            const res = await apiFetch(`/api/teams/${targetTeamId}/reorder`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ playerIds: orderedIds })
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.message || 'Could not save roster order');
            }
            toast.success('Order Saved', 'Team roster position updated.');
        } catch (err: any) {
            toast.error('Reorder Failed', err.message || 'Could not save roster order');
            if (selectedTournament?._id) fetchTournamentDetails(selectedTournament._id);
        }
    };

    const webBaseUrl = process.env.EXPO_PUBLIC_WEB_URL || 'https://dabcricauction.vercel.app';
    const spectatorUrl = `${webBaseUrl}/auction/${selectedTournament?._id || ''}`;
    const registrationUrl = `${webBaseUrl}/register-player/${selectedTournament?._id || ''}`;

    return (
        <SafeAreaView style={[styles.container, styles.safeTop, { backgroundColor: colors.bg }]}>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

            {/* Top Brand Header */}
            <View style={styles.header}>
                <View style={styles.brandRow}>
                    <Image
                        source={require('../assets/logo.png')}
                        style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0' }}
                        resizeMode="contain"
                    />
                    <View>
                        <Text style={styles.headerTitle}>Dab Cric Auction</Text>
                        <Text style={styles.headerSub}>Executive Control Hub</Text>
                    </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {activeTab === 'tournaments' && (
                        <TouchableOpacity
                            onPress={handleOpenCreateTournamentModal}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                backgroundColor: '#2563eb',
                                paddingHorizontal: 10,
                                paddingVertical: 7,
                                borderRadius: 10,
                            }}
                        >
                            <Plus size={14} color="#ffffff" />
                            <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>Create</Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        onPress={() => setProfileModalVisible(true)}
                        style={[styles.logoutBtn, { borderColor: colors.border, backgroundColor: colors.cardAlt }]}
                    >
                        <User size={15} color={colors.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => checkForAppUpdates(true)}
                        style={[styles.logoutBtn, { borderColor: isDark ? '#2563eb' : '#bfdbfe', backgroundColor: isDark ? '#172554' : '#eff6ff' }]}
                    >
                        <RefreshCw size={14} color={isDark ? '#60a5fa' : '#2563eb'} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
                        <LogOut size={16} color={colors.muted} />
                    </TouchableOpacity>
                </View>
            </View>

            {/* Tournament Selector Dropdown (Replaces horizontal scroll pills) */}
            <View style={styles.selectorStrip}>
                <Text style={styles.selectorLabel}>ACTIVE TOURNAMENT SCOPE</Text>
                <TouchableOpacity
                    style={styles.dropdownTrigger}
                    onPress={() => setTourneyDropdownVisible(true)}
                    activeOpacity={0.8}
                >
                    <View style={styles.dropdownLeft}>
                        <View style={styles.dropdownBadge}>
                            <Trophy size={14} color="#2563eb" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.dropdownTitle} numberOfLines={1}>
                                {selectedTournament?.name || 'Select a Tournament'}
                            </Text>
                            <Text style={styles.dropdownSub} numberOfLines={1}>
                                {selectedTournament
                                    ? `${selectedTournament.status === 'completed' ? '🏆 Completed' : (selectedTournament.status === 'live' || selectedTournament.status === 'active') ? '● Live' : '○ Upcoming'} • Squad: ${selectedTournament.squadSizeLimit || 25} • ${selectedTournament.budgetScale === 'K_TO_L' ? 'K → L' : 'L → Cr'}`
                                    : 'Tap to choose tournament'}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.dropdownRight}>
                        <Text style={styles.dropdownSwitchText}>Switch</Text>
                        <ChevronDown size={14} color="#2563eb" />
                    </View>
                </TouchableOpacity>
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={{ flex: 1 }}
            >
                <ScrollView
                    scrollEnabled={!isDraggingReorder}
                    contentContainerStyle={styles.content}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    automaticallyAdjustKeyboardInsets={true}
                    keyboardDismissMode="on-drag"
                >
                    {/* ========================================================================= */}
                    {/* TAB 1: TOURNAMENTS HUB */}
                    {/* ========================================================================= */}
                    {activeTab === 'tournaments' && (
                        <View>
                            {/* KPI Metrics */}
                            <View style={styles.kpiGrid}>
                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>TOURNAMENTS</Text>
                                        <Trophy size={14} color="#2563eb" />
                                    </View>
                                    <Text style={styles.kpiValue}>{tournaments.length}</Text>
                                    <Text style={styles.kpiSub}>Total events</Text>
                                </View>

                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>LIVE ROOMS</Text>
                                        <Radio size={14} color="#16a34a" />
                                    </View>
                                    <Text style={[styles.kpiValue, { color: '#16a34a' }]}>{liveCount}</Text>
                                    <Text style={styles.kpiSub}>Active auctions</Text>
                                </View>

                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>TEAMS</Text>
                                        <Shield size={14} color="#4f46e5" />
                                    </View>
                                    <Text style={styles.kpiValue}>{teams.length}</Text>
                                    <Text style={styles.kpiSub}>In selected</Text>
                                </View>

                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>PLAYERS</Text>
                                        <Users size={14} color="#d97706" />
                                    </View>
                                    <Text style={styles.kpiValue}>{allDisplayPlayers.length}</Text>
                                    <Text style={styles.kpiSub}>Incl. captains</Text>
                                </View>
                            </View>

                            {/* Status Filter Chips */}
                            <View style={styles.filterChipRow}>
                                {(['ALL', 'LIVE', 'UPCOMING', 'COMPLETED'] as const).map(chip => (
                                    <TouchableOpacity
                                        key={chip}
                                        style={[styles.filterChip, tourneyFilter === chip && styles.filterChipActive]}
                                        onPress={() => setTourneyFilter(chip)}
                                    >
                                        <Text style={[styles.filterChipText, tourneyFilter === chip && styles.filterChipTextActive]}>
                                            {chip === 'ALL' ? 'All Tournaments' : chip}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.listTitle}>All Tournaments ({filteredTournaments.length})</Text>
                                    <Text style={styles.listHint}>Tap any tournament to inspect Console, Credentials, Links & Settings</Text>
                                </View>
                            </View>

                            {filteredTournaments.length === 0 ? (
                                <View style={{ backgroundColor: '#ffffff', borderRadius: 20, padding: 24, alignItems: 'center', marginTop: 12, borderWidth: 1, borderColor: '#cbd5e1', borderStyle: 'dashed' }}>
                                    <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: '#eff6ff', justifyContent: 'center', alignItems: 'center', marginBottom: 12 }}>
                                        <Trophy size={28} color="#2563eb" />
                                    </View>
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#0f172a', marginBottom: 4, textAlign: 'center' }}>
                                        Welcome to Your Workspace!
                                    </Text>
                                    <Text style={{ fontSize: 12, color: '#64748b', textAlign: 'center', lineHeight: 18, marginBottom: 16 }}>
                                        You haven't created any tournaments yet. As a tournament organizer, you have your own dedicated workspace. Tap below to create your first tournament.
                                    </Text>
                                    <TouchableOpacity
                                        style={[styles.addBtn, { alignSelf: 'center', paddingHorizontal: 20 }]}
                                        onPress={handleCreateTournament}
                                    >
                                        <Plus size={16} color="#ffffff" />
                                        <Text style={styles.addBtnText}>Create Your First Tournament</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                filteredTournaments.map(t => {
                                const isSelected = selectedTournament?._id === t._id;
                                return (
                                    <TouchableOpacity
                                        key={t._id}
                                        style={[styles.tourneyCard, isSelected && styles.tourneyCardSelected]}
                                        onPress={() => handleOpenHub(t)}
                                        activeOpacity={0.7}
                                    >
                                        <View style={styles.tourneyCardTop}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 8 }}>
                                                {t.logo ? (
                                                    <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden', padding: 2, justifyContent: 'center', alignItems: 'center' }}>
                                                        <SafeImage
                                                            uri={t.logo}
                                                            style={{ width: '100%', height: '100%', borderRadius: 8 }}
                                                            previewable={true}
                                                            previewTitle={t.name}
                                                            fallback={
                                                                <View style={{ width: '100%', height: '100%', backgroundColor: '#2563eb', borderRadius: 8, justifyContent: 'center', alignItems: 'center' }}>
                                                                    <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '900' }}>{t.name.substring(0, 2).toUpperCase()}</Text>
                                                                </View>
                                                            }
                                                        />
                                                    </View>
                                                ) : (
                                                    <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', justifyContent: 'center', alignItems: 'center' }}>
                                                        <Text style={{ color: '#2563eb', fontSize: 13, fontWeight: '900' }}>{t.name.substring(0, 2).toUpperCase()}</Text>
                                                    </View>
                                                )}
                                                <View style={{ flex: 1 }}>
                                                    <Text style={styles.tourneyName}>{t.name}</Text>
                                                    <Text style={styles.tourneyMeta}>
                                                        {t.auctionType === 'admin_driven' ? 'Admin Driven' : 'Owner Driven'} • Squad: {t.squadSizeLimit || 25} • {t.budgetScale === 'K_TO_L' ? 'K → L (Club)' : 'L → Cr (IPL)'}
                                                    </Text>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                                                        <TouchableOpacity
                                                            onPress={() => setAnalyticsTournament(t)}
                                                            style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: isDark ? '#1e293b' : '#f1f5f9', borderWidth: 1, borderColor: isDark ? '#334155' : '#e2e8f0', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 8 }}
                                                        >
                                                            <Eye size={10} color={isDark ? '#94a3b8' : '#475569'} />
                                                            <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#cbd5e1' : '#334155' }}>
                                                                {Number(t.viewsCount || 0).toLocaleString()} Views
                                                            </Text>
                                                        </TouchableOpacity>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: isDark ? '#052e16' : '#ecfdf5', borderWidth: 1, borderColor: isDark ? '#166534' : '#a7f3d0', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 8 }}>
                                                            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981' }} />
                                                            <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#4ade80' : '#047857' }}>
                                                                {Number(t.liveViewers || 0)} Live
                                                            </Text>
                                                        </View>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: isDark ? '#451a03' : '#fffbeb', borderWidth: 1, borderColor: isDark ? '#b45309' : '#fde68a', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 8 }}>
                                                            <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#fbbf24' : '#b45309' }}>
                                                                🏆 {Math.max(Number(t.peakLiveViewers || 0), Number(t.liveViewers || 0))} Peak
                                                            </Text>
                                                        </View>
                                                    </View>
                                                </View>
                                            </View>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <TouchableOpacity
                                                    style={[
                                                        styles.statusBadge,
                                                        t.status === 'completed'
                                                            ? styles.statusCompleted
                                                            : (t.status === 'live' || t.status === 'active') && styles.statusLive
                                                    ]}
                                                    onPress={() => handleToggleTournamentStatus(t)}
                                                >
                                                    <Text style={[
                                                        styles.statusText,
                                                        t.status === 'completed'
                                                            ? styles.statusTextCompleted
                                                            : (t.status === 'live' || t.status === 'active') && styles.statusTextLive
                                                    ]}>
                                                        {t.status === 'completed' ? '🏆 COMPLETED' : (t.status === 'live' || t.status === 'active') ? '● ACTIVE' : '○ INACTIVE'}
                                                    </Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.deleteTourneyBtn, { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }]}
                                                    onPress={() => handleOpenEditTournament(t)}
                                                >
                                                    <Edit2 size={13} color="#2563eb" />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={styles.deleteTourneyBtn}
                                                    onPress={() => handleDeleteTournament(t._id, t.name)}
                                                >
                                                    <Trash2 size={13} color="#dc2626" />
                                                </TouchableOpacity>
                                            </View>
                                        </View>

                                        {/* Action Chips */}
                                        <View style={styles.actionChipRow}>
                                            <TouchableOpacity
                                                style={styles.actionChipPrimary}
                                                onPress={() => onLaunchConsole(t._id)}
                                            >
                                                <Play size={11} color="#ffffff" />
                                                <Text style={styles.actionChipPrimaryText}>Console</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={styles.actionChipPurple}
                                                onPress={() => {
                                                    setSelectedTournament(t);
                                                    setActiveTab('slots');
                                                }}
                                            >
                                                <Layers size={11} color="#7c3aed" />
                                                <Text style={styles.actionChipPurpleText}>Slots</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={styles.actionChipAmber}
                                                onPress={() => {
                                                    setSelectedTournament(t);
                                                    setActiveTab('credentials');
                                                }}
                                            >
                                                <KeyRound size={11} color="#b45309" />
                                                <Text style={styles.actionChipAmberText}>Credentials</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={styles.actionChip}
                                                onPress={() => onOpenPlayerRegistration(t._id)}
                                            >
                                                <UserPlus size={11} color="#2563eb" />
                                                <Text style={styles.actionChipText}>Self-Reg</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={styles.actionChip}
                                                onPress={() => onOpenSpectator(t._id)}
                                            >
                                                <Eye size={11} color="#059669" />
                                                <Text style={styles.actionChipText}>Spectator</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={[styles.actionChip, { backgroundColor: '#ecfeff', borderColor: '#a5f3fc' }]}
                                                onPress={() => setAnalyticsTournament(t)}
                                            >
                                                <TrendingUp size={11} color="#0891b2" />
                                                <Text style={[styles.actionChipText, { color: '#0e7490' }]}>Analytics</Text>
                                            </TouchableOpacity>
                                        </View>
                                    </TouchableOpacity>
                                );
                            }))}
                        </View>
                    )}

                    {/* ========================================================================= */}
                    {/* TAB 2: TEAMS ROSTER */}
                    {/* ========================================================================= */}
                    {activeTab === 'teams' && (
                        <View>
                            <View style={styles.scopeBanner}>
                                <Shield size={14} color="#2563eb" />
                                <Text style={styles.scopeBannerText} numberOfLines={1}>
                                    Managing Teams for: <Text style={{ fontWeight: '900' }}>{selectedTournament?.name}</Text>
                                </Text>
                            </View>

                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.listTitle}>Registered Teams ({teams.length})</Text>
                                    <Text style={styles.listHint}>Tap any team card to inspect Squad</Text>
                                </View>
                                <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#0f172a', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10 }}
                                    onPress={() => setExportModalState({ visible: true, type: 'summary' })}
                                >
                                    <Download size={13} color="#fbbf24" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Export</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#4f46e5', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 }}
                                    onPress={() => setTradeModalVisible(true)}
                                >
                                    <ArrowLeftRight size={13} color="#ffffff" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Trade</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#2563eb', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 }}
                                    onPress={() => {
                                        setEditingTeamData(null);
                                        setAddTeamModalVisible(true);
                                    }}
                                >
                                    <Plus size={14} color="#ffffff" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Add Team</Text>
                                </TouchableOpacity>
                            </View>

                            {teams.map(tm => {
                                const teamAcquired = players.filter(p => (p.soldToTeamId === tm._id || p.soldToTeamId === tm.id) && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_'));
                                const squadCount = teamAcquired.length + (tm.isOwnerCaptain ? 1 : 0);
                                const remainingPurse = Math.max(0, (tm.budget || 100) - (tm.spent || 0)).toFixed(2);

                                return (
                                    <TouchableOpacity
                                        key={tm._id}
                                        style={styles.card}
                                        onPress={() => handleOpenSquadModal(tm)}
                                        activeOpacity={0.7}
                                    >
                                        <View style={styles.cardHeader}>
                                            <View style={styles.teamHeaderRow}>
                                                <View style={styles.teamLogoBox}>
                                                    <SafeImage
                                                        uri={tm.logo}
                                                        style={styles.teamLogoImg}
                                                        fallback={<Text style={styles.teamLogoFallbackText}>{tm.shortName || tm.name?.substring(0, 3)}</Text>}
                                                        previewable={true}
                                                        previewTitle={tm.name}
                                                    />
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={styles.cardTitle}>{tm.name}</Text>
                                                    <View style={styles.codeBadge}>
                                                        <Text style={styles.codeBadgeText}>{tm.shortName}</Text>
                                                    </View>
                                                </View>
                                            </View>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <TouchableOpacity
                                                    onPress={() => {
                                                        setEditingTeamData(tm);
                                                        setAddTeamModalVisible(true);
                                                    }}
                                                    style={[styles.deleteIcon, { backgroundColor: isDark ? '#172554' : '#eff6ff', borderRadius: 8, borderWidth: 1, borderColor: isDark ? '#1e40af' : '#bfdbfe' }]}
                                                    accessibilityLabel="Edit Team"
                                                >
                                                    <Edit2 size={13} color={isDark ? '#60a5fa' : '#2563eb'} />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    onPress={() => handleDeleteTeam(tm._id, tm.name)}
                                                    style={styles.deleteIcon}
                                                >
                                                    <Trash2 size={14} color="#dc2626" />
                                                </TouchableOpacity>
                                            </View>
                                        </View>

                                        {/* Captain Banner */}
                                        {tm.isOwnerCaptain && (() => {
                                            const ownerCred = (credentialsList || []).find(c => (c.teamId === tm._id || c.teamId === tm.id || c.team_id === tm._id || c.team_id === tm.id) && c.role === 'team_owner');
                                            const tmCapPhoto = tm.captainPhoto || (tm as any).captain_photo || ownerCred?.captainPhoto || ownerCred?.captain_photo || '';
                                            const tmCapName = tm.captainName || (tm as any).captain_name || ownerCred?.captainName || ownerCred?.captain_name || `${tm.name} Captain`;
                                            return (
                                                <View style={styles.captainBanner}>
                                                    <SafeImage
                                                        uri={tmCapPhoto}
                                                        style={{ width: 22, height: 22, borderRadius: 11, marginRight: 6 }}
                                                        fallback={<Crown size={12} color="#b45309" />}
                                                        previewable={true}
                                                        previewTitle={tmCapName}
                                                    />
                                                    <Text style={styles.captainBannerText}>
                                                        Captain: <Text style={{ fontWeight: '900' }}>{tmCapName}</Text> ({formatPrice(tm.captainPrice || (isKtoL ? 3 : 15))} Retained)
                                                    </Text>
                                                </View>
                                            );
                                        })()}

                                        {/* Financial Grid */}
                                        <View style={styles.statsStrip}>
                                            <Text style={styles.statItem}>Purse: <Text style={styles.statBold}>₹{tm.budget} {largeUnit}</Text></Text>
                                            <Text style={styles.statItem}>Spent: <Text style={[styles.statBold, { color: '#dc2626' }]}>₹{tm.spent || 0} {largeUnit}</Text></Text>
                                            <Text style={styles.statItem}>Remaining: <Text style={[styles.statBold, { color: '#16a34a' }]}>₹{remainingPurse} {largeUnit}</Text></Text>
                                        </View>

                                        <View style={styles.teamRosterFooter}>
                                            <Text style={styles.squadLimitNote}>
                                                Squad: {squadCount} / {selectedTournament?.squadSizeLimit || 25} players
                                            </Text>
                                            <Text style={styles.viewSquadLink}>View Squad & Sold Prices →</Text>
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}

                            {/* Pending Players Pool Section */}
                            <View style={styles.unsoldSection}>
                                <View style={styles.unsoldHeaderRow}>
                                    <View>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                            <Text style={styles.unsoldTitle}>
                                                Pending Players Pool ({pendingPlayersCount})
                                            </Text>
                                            <View style={[styles.reAuctionBadge, { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }]}>
                                                <Text style={[styles.reAuctionBadgeText, { color: '#1d4ed8' }]}>Awaiting</Text>
                                            </View>
                                        </View>
                                        <Text style={styles.unsoldSub}>
                                            Registered players waiting for live bidding or direct allocation
                                        </Text>
                                    </View>
                                    <TouchableOpacity
                                        style={[styles.reAuctionActionBtn, { backgroundColor: '#2563eb' }]}
                                        onPress={() => {
                                            setActiveTab('players');
                                            setPlayerStatusFilter('Pending');
                                        }}
                                    >
                                        <Text style={styles.reAuctionActionBtnText}>View All</Text>
                                    </TouchableOpacity>
                                </View>

                                {pendingPlayersCount === 0 ? (
                                    <View style={styles.emptySlotBox}>
                                        <Text style={styles.emptySlotText}>No pending players awaiting auction.</Text>
                                    </View>
                                ) : (
                                    allDisplayPlayers
                                        .filter(p => !p.isCaptain && !p.isDirectOwnerCaptain && p.status !== 'sold' && p.status !== 'unsold' && p.status !== 'injured')
                                        .slice(0, 15)
                                        .map(p => (
                                            <View key={p._id} style={styles.unsoldPlayerCard}>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={styles.unsoldPlayerName}>{p.name}</Text>
                                                    <Text style={styles.unsoldPlayerMeta}>
                                                        {p.category} • Base: ₹{p.basePrice || 0} {smallUnit}
                                                    </Text>
                                                </View>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    <View style={[styles.unsoldTag, { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }]}>
                                                        <Text style={[styles.unsoldTagText, { color: '#2563eb' }]}>PENDING</Text>
                                                    </View>
                                                    <TouchableOpacity
                                                        onPress={() => handleOpenDirectSell(p)}
                                                        style={{
                                                            backgroundColor: '#ecfdf5',
                                                            borderColor: '#a7f3d0',
                                                            borderWidth: 1,
                                                            paddingHorizontal: 8,
                                                            paddingVertical: 3,
                                                            borderRadius: 6,
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            gap: 4
                                                        }}
                                                    >
                                                        <Gavel size={10} color="#059669" />
                                                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#047857' }}>Sell</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            </View>
                                        ))
                                )}
                                {pendingPlayersCount > 15 && (
                                    <TouchableOpacity
                                        onPress={() => {
                                            setActiveTab('players');
                                            setPlayerStatusFilter('Pending');
                                        }}
                                        style={{ marginTop: 8, paddingVertical: 8, alignItems: 'center', backgroundColor: '#f1f5f9', borderRadius: 8 }}
                                    >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#2563eb' }}>
                                            + {pendingPlayersCount - 15} more in Players tab →
                                        </Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Unsold Players Section */}
                            <View style={styles.unsoldSection}>
                                <View style={styles.unsoldHeaderRow}>
                                    <View>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                            <Text style={styles.unsoldTitle}>
                                                Unsold Players Pool ({players.filter(p => p.status === 'unsold').length})
                                            </Text>
                                            <View style={styles.reAuctionBadge}>
                                                <Text style={styles.reAuctionBadgeText}>Re-Auction</Text>
                                            </View>
                                        </View>
                                        <Text style={styles.unsoldSub}>
                                            Players who went unsold in initial rounds
                                        </Text>
                                    </View>
                                    {players.filter(p => p.status === 'unsold').length > 0 && (
                                        <TouchableOpacity
                                            style={styles.reAuctionActionBtn}
                                            onPress={handleReopenUnsoldPlayers}
                                        >
                                            <RefreshCw size={12} color="#ffffff" />
                                            <Text style={styles.reAuctionActionBtnText}>Re-Auction Slot</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>

                                {players.filter(p => p.status === 'unsold').length === 0 ? (
                                    <View style={styles.emptySlotBox}>
                                        <Text style={styles.emptySlotText}>No unsold players currently in this tournament.</Text>
                                    </View>
                                ) : (
                                    players.filter(p => p.status === 'unsold').map(p => (
                                        <View key={p._id} style={styles.unsoldPlayerCard}>
                                            <View>
                                                <Text style={styles.unsoldPlayerName}>{p.name}</Text>
                                                <Text style={styles.unsoldPlayerMeta}>
                                                    {p.category} • Base: ₹{p.basePrice || 0} {smallUnit}
                                                </Text>
                                            </View>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <View style={styles.unsoldTag}>
                                                    <Text style={styles.unsoldTagText}>UNSOLD</Text>
                                                </View>
                                                <TouchableOpacity
                                                    onPress={() => handleOpenDirectSell(p)}
                                                    style={{
                                                        backgroundColor: '#ecfdf5',
                                                        borderColor: '#a7f3d0',
                                                        borderWidth: 1,
                                                        paddingHorizontal: 8,
                                                        paddingVertical: 3,
                                                        borderRadius: 6,
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        gap: 4
                                                    }}
                                                >
                                                    <Gavel size={10} color="#059669" />
                                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#047857' }}>Sell</Text>
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    ))
                                )}
                            </View>

                            {/* Injured Players Section */}
                            <View style={{ marginTop: 20 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                    <HeartPulse size={15} color="#e11d48" />
                                    <Text style={styles.listTitle}>Injured Players ({players.filter(p => p.status === 'injured').length})</Text>
                                </View>
                                <Text style={[styles.listHint, { marginBottom: 10 }]}>
                                    Players substituted due to injury. If fit again, they can be shifted back to Unsold for re-auction.
                                </Text>

                                {players.filter(p => p.status === 'injured').length === 0 ? (
                                    <View style={styles.emptySlotBox}>
                                        <Text style={styles.emptySlotText}>No injured players in this tournament.</Text>
                                    </View>
                                ) : (
                                    players.filter(p => p.status === 'injured').map(p => (
                                        <View key={p._id} style={[styles.unsoldPlayerCard, { borderLeftWidth: 3, borderLeftColor: '#e11d48', alignItems: 'center' }]}>
                                            <View style={{ flex: 1 }}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    <Text style={styles.unsoldPlayerName}>{p.name}</Text>
                                                    <View style={{ backgroundColor: '#ffe4e6', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                                                        <Text style={{ fontSize: 9, fontWeight: '800', color: '#e11d48' }}>INJURED</Text>
                                                    </View>
                                                </View>
                                                <Text style={styles.unsoldPlayerMeta}>
                                                    {p.category} • Base: ₹{p.basePrice || 0} {smallUnit}
                                                </Text>
                                            </View>
                                            <TouchableOpacity
                                                onPress={() => handleMoveInjuredToUnsold(p)}
                                                style={{ backgroundColor: '#f59e0b', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}
                                            >
                                                <ArrowRight size={11} color="#ffffff" />
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Move to Unsold</Text>
                                            </TouchableOpacity>
                                        </View>
                                    ))
                                )}
                            </View>
                        </View>
                    )}

                    {/* ========================================================================= */}
                    {/* TAB 3: PLAYERS POOL */}
                    {/* ========================================================================= */}
                    {activeTab === 'players' && (
                        <View>
                            <View style={styles.scopeBanner}>
                                <Users size={14} color="#2563eb" />
                                <Text style={styles.scopeBannerText} numberOfLines={1}>
                                    Managing Players for: <Text style={{ fontWeight: '900' }}>{selectedTournament?.name}</Text>
                                </Text>
                            </View>

                            {/* Search & Role Filter Bar */}
                            <View style={styles.searchBarContainer}>
                                <Search size={14} color="#94a3b8" />
                                <TextInput
                                    style={styles.searchInput}
                                    placeholder="Search by name, city, role, team, mobile, price..."
                                    placeholderTextColor="#94a3b8"
                                    value={playerSearchQuery}
                                    onChangeText={setPlayerSearchQuery}
                                />
                                {playerSearchQuery ? (
                                    <TouchableOpacity onPress={() => setPlayerSearchQuery('')}>
                                        <X size={14} color="#94a3b8" />
                                    </TouchableOpacity>
                                ) : null}
                            </View>

                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipScroll}>
                                {['ALL', 'Batsman', 'Bowler', 'All-Rounder', 'Wicket Keeper'].map(role => (
                                    <TouchableOpacity
                                        key={role}
                                        style={[styles.filterChip, playerRoleFilter === role && styles.filterChipActive]}
                                        onPress={() => setPlayerRoleFilter(role)}
                                    >
                                        <Text style={[styles.filterChipText, playerRoleFilter === role && styles.filterChipTextActive]}>
                                            {role === 'ALL' ? 'All Roles' : role.split(' ')[0]}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>

                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipScroll}>
                                {[
                                    { key: 'ALL', label: `ALL (${allDisplayPlayers.length})` },
                                    { key: 'Pending', label: `Pending (${pendingPlayersCount})` },
                                    { key: 'Sold', label: `Sold (${soldPlayersCount})` },
                                    { key: 'Unsold', label: `Unsold (${unsoldPlayersCount})` },
                                    { key: 'Injured', label: `Injured (${injuredPlayersCount})` }
                                ].map(item => {
                                    const isActive = playerStatusFilter === item.key || (item.key === 'Pending' && playerStatusFilter === 'Available');
                                    return (
                                        <TouchableOpacity
                                            key={item.key}
                                            style={[styles.statusFilterChip, isActive && styles.statusFilterChipActive]}
                                            onPress={() => setPlayerStatusFilter(item.key)}
                                        >
                                            <Text style={[styles.statusFilterChipText, isActive && styles.statusFilterChipTextActive]}>
                                                {item.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>

                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipScroll}>
                                {[
                                    { key: 'default', label: 'Default Added' },
                                    { key: 'name_asc', label: 'Name (A → Z)' },
                                    { key: 'name_desc', label: 'Name (Z → A)' },
                                    { key: 'city_asc', label: 'City (A → Z)' },
                                    { key: 'city_desc', label: 'City (Z → A)' }
                                ].map(opt => {
                                    const isSel = playerSortBy === opt.key;
                                    return (
                                        <TouchableOpacity
                                            key={opt.key}
                                            style={[styles.filterChip, isSel && styles.filterChipActive]}
                                            onPress={() => setPlayerSortBy(opt.key as any)}
                                        >
                                            <Text style={[styles.filterChipText, isSel && styles.filterChipTextActive]}>
                                                {opt.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>

                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 6, flexWrap: 'wrap' }}>
                                <Text style={[styles.listTitle, { marginBottom: 0, flex: 1 }]}>Auction Players ({filteredPlayers.length})</Text>
                                <TouchableOpacity
                                    onPress={() => setExportModalState({ visible: true, type: 'players' })}
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0f172a', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                                >
                                    <Download size={12} color="#fbbf24" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Export</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => onOpenPlayerRegistration(selectedTournament?._id)}
                                    style={styles.publicFormLinkBtn}
                                >
                                    <Text style={styles.publicFormLinkText}>Self-Reg</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => {
                                        setEditingPlayerData(null);
                                        setAddPlayerModalVisible(true);
                                    }}
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#2563eb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                                >
                                    <Plus size={13} color="#ffffff" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Add Player</Text>
                                </TouchableOpacity>
                            </View>

                            {filteredPlayers.map(p => {
                                const isCap = p.isCaptain || p.isDirectOwnerCaptain;
                                const assignedTeamObj = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
                                const teamAssigned = p.soldToTeamName || assignedTeamObj?.name;
                                const teamLogo = (p as any).teamLogo || assignedTeamObj?.logo || (assignedTeamObj as any)?.team_logo || '';

                                return (
                                    <View key={p._id} style={[styles.card, isCap && styles.captainCard]}>
                                        <View style={styles.cardHeader}>
                                            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, flex: 1, paddingRight: 8 }}>
                                                <View style={styles.playerAvatarBox}>
                                                    <SafeImage
                                                        uri={p.image}
                                                        style={styles.playerAvatarImg}
                                                        previewable={true}
                                                        previewTitle={p.name}
                                                        fallback={isCap ? <Crown size={20} color="#b45309" /> : <User size={20} color="#94a3b8" />}
                                                    />
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                        <Text style={styles.cardTitle}>{p.name}</Text>
                                                        {isCap && (
                                                            <View style={styles.captainPill}>
                                                                <Crown size={10} color="#b45309" />
                                                                <Text style={styles.captainPillText}>OWNER & CAPTAIN</Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    <Text style={styles.cardSub}>
                                                        Role: {p.category}{(p.city || p.stats?.city) ? ` • 📍 ${p.city || p.stats?.city}` : ''} • {isCap ? `Fee: ${formatPrice(p.soldPrice || p.sold_price || p.basePrice)}` : p.status === 'sold' ? `Sold: ${formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)} (Base: ${formatPrice(p.basePrice)})` : `Base: ${formatPrice(p.basePrice)}`}
                                                    </Text>
                                                    {p.stats && (
                                                        <Text style={{ fontSize: 11, color: '#64748b', marginTop: 2, fontWeight: '500' }}>
                                                            M: {p.stats.matches || 0} • R: {p.stats.runs || 0} • W: {p.stats.wickets || 0} • Econ: {p.stats.economy || p.economy || '-'}
                                                        </Text>
                                                    )}

                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                                                        <View style={{
                                                            backgroundColor: isCap ? '#fef3c7' : p.status === 'sold' ? '#dcfce7' : p.status === 'unsold' ? '#fee2e2' : p.status === 'injured' ? '#ffe4e6' : '#f1f5f9',
                                                            paddingHorizontal: 7,
                                                            paddingVertical: 2,
                                                            borderRadius: 6
                                                        }}>
                                                            <Text style={{
                                                                fontSize: 10,
                                                                fontWeight: '800',
                                                                color: isCap ? '#92400e' : p.status === 'sold' ? '#15803d' : p.status === 'unsold' ? '#b91c1c' : p.status === 'injured' ? '#e11d48' : '#64748b'
                                                            }}>
                                                                {isCap ? `🚫 DIRECT SQUAD (${formatPrice(p.soldPrice || p.sold_price || p.basePrice)})` : p.status === 'sold' ? `SOLD • ${formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)}` : p.status === 'injured' ? `🚑 INJURED` : `${(p.status || 'AVAILABLE').toUpperCase()}`}
                                                            </Text>
                                                        </View>
                                                        {p.status === 'injured' && (
                                                            <TouchableOpacity
                                                                onPress={() => handleMoveInjuredToUnsold(p)}
                                                                style={{ backgroundColor: isDark ? '#1c1917' : '#fffbeb', borderColor: isDark ? '#78350f' : '#fde68a', borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                                                            >
                                                                <ArrowRight size={10} color={isDark ? '#fbbf24' : '#d97706'} />
                                                                <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#fbbf24' : '#b45309' }}>Move to Unsold</Text>
                                                            </TouchableOpacity>
                                                        )}
                                                        {!isCap && p.status !== 'sold' && p.status !== 'injured' && (
                                                            <TouchableOpacity
                                                                onPress={() => handleOpenDirectSell(p)}
                                                                style={{ backgroundColor: isDark ? '#0f291e' : '#ecfdf5', borderColor: isDark ? '#166534' : '#a7f3d0', borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                                                            >
                                                                <Gavel size={10} color={isDark ? '#4ade80' : '#059669'} />
                                                                <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#4ade80' : '#047857' }}>Sell to Team</Text>
                                                            </TouchableOpacity>
                                                        )}
                                                        {teamAssigned && (
                                                            <View style={{ backgroundColor: isDark ? '#172554' : '#eff6ff', borderWidth: isDark ? 1 : 0, borderColor: '#1e40af', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                                {teamLogo ? (
                                                                    <SafeImage
                                                                        uri={teamLogo}
                                                                        style={{ width: 14, height: 14, borderRadius: 3, resizeMode: 'contain' }}
                                                                        previewable={true}
                                                                        previewTitle={teamAssigned}
                                                                    />
                                                                ) : null}
                                                                <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#93c5fd' : '#1d4ed8' }}>
                                                                    {teamAssigned}
                                                                </Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                </View>
                                            </View>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <TouchableOpacity
                                                    onPress={() => {
                                                        setEditingPlayerData(p);
                                                        setAddPlayerModalVisible(true);
                                                    }}
                                                    style={[styles.deleteIcon, { backgroundColor: isDark ? '#172554' : '#eff6ff', borderRadius: 8, borderWidth: 1, borderColor: isDark ? '#1e40af' : '#bfdbfe' }]}
                                                    accessibilityLabel="Edit Player"
                                                >
                                                    <Edit2 size={13} color={isDark ? '#60a5fa' : '#2563eb'} />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    onPress={() => handleDeletePlayer(p._id, p.name)}
                                                    style={styles.deleteIcon}
                                                >
                                                    <Trash2 size={14} color="#dc2626" />
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    </View>
                                );
                            })}
                        </View>
                    )}

                    {/* ========================================================================= */}
                    {/* TAB 4: SLOTS / SETS (PER-TOURNAMENT TIER SETS) */}
                    {/* ========================================================================= */}
                    {activeTab === 'slots' && (
                        <View>
                            <View style={[styles.scopeBanner, { backgroundColor: isDark ? '#1a1429' : '#f5f3ff', borderColor: isDark ? '#7c3aed' : '#ddd6fe' }]}>
                                <Layers size={14} color={isDark ? '#c084fc' : '#7c3aed'} />
                                <Text style={[styles.scopeBannerText, { color: isDark ? '#d8b4fe' : '#6d28d9' }]} numberOfLines={1}>
                                    Configure Slots / Sets for: <Text style={{ fontWeight: '900' }}>{selectedTournament?.name}</Text>
                                </Text>
                            </View>

                            {/* Create / Edit Slot Form */}
                            <View style={[styles.formCard, editingSlot && { borderColor: '#818cf8', backgroundColor: '#eef2ff' }]}>
                                <View style={[styles.formCardHeader, { justifyContent: 'space-between' }]}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                                        <Layers size={14} color={editingSlot ? '#4338ca' : '#7c3aed'} />
                                        <Text style={[styles.formTitle, { color: editingSlot ? '#3730a3' : '#6d28d9' }]}>
                                            {editingSlot ? `EDIT SLOT: ${editingSlot.name}` : 'CREATE NEW SLOT / TIER SET'}
                                        </Text>
                                    </View>
                                    {editingSlot && (
                                        <TouchableOpacity
                                            onPress={handleCancelEditSlot}
                                            style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1' }}
                                        >
                                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#475569' }}>Cancel</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                                <TextInput
                                    style={styles.input}
                                    placeholder="Slot Name (e.g. Marquee Batsmen Tier 1)"
                                    placeholderTextColor="#94a3b8"
                                    value={newSlotName}
                                    onChangeText={setNewSlotName}
                                />
                                <View style={styles.pickerRow}>
                                    {['Batsman', 'Bowler', 'All-Rounder', 'Wicket Keeper'].map(role => (
                                        <TouchableOpacity
                                            key={role}
                                            style={[styles.catPick, newSlotRole === role && styles.catPickActivePurple]}
                                            onPress={() => setNewSlotRole(role)}
                                        >
                                            <Text style={[styles.catPickText, newSlotRole === role && { color: '#7c3aed', fontWeight: '900' }]}>
                                                {role.split(' ')[0]}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                                <Text style={styles.inputLabel}>SLOT BASE PRICE (E.G. 5 L, 20 K, 1.5 CR)</Text>
                                <TextInput
                                    style={styles.input}
                                    placeholder={isKtoL ? 'e.g. 20 K or 5 L' : 'e.g. 100 L or 2 Cr'}
                                    placeholderTextColor="#94a3b8"
                                    keyboardType="default"
                                    value={newSlotBasePrice}
                                    onChangeText={setNewSlotBasePrice}
                                />
                                <TouchableOpacity
                                    style={[styles.addBtn, { backgroundColor: editingSlot ? '#4338ca' : '#7c3aed' }]}
                                    onPress={handleSaveSlot}
                                    disabled={savingSlot}
                                >
                                    {savingSlot ? (
                                        <ActivityIndicator size="small" color="#ffffff" />
                                    ) : (
                                        <>
                                            {editingSlot ? <Check size={14} color="#ffffff" /> : <Plus size={14} color="#ffffff" />}
                                            <Text style={styles.addBtnText}>
                                                {editingSlot ? 'Update Slot Details' : 'Add Slot (Auto-Sets Base Price)'}
                                            </Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                            </View>

                            {/* Slots CSV Import / Demo / Export Bar */}
                            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                                <TouchableOpacity
                                    style={{ flex: 1, minWidth: 95, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#f5f3ff', borderWidth: 1, borderColor: '#ddd6fe', paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10 }}
                                    onPress={async () => {
                                        if (!selectedTournament?._id) return;
                                        try {
                                            const DocumentPicker = require('expo-document-picker');
                                            let csvContent = '';
                                            if (DocumentPicker?.getDocumentAsync) {
                                                const res = await DocumentPicker.getDocumentAsync({
                                                    type: ['text/csv', 'text/comma-separated-values', 'application/csv', 'text/plain', '*/*'],
                                                    copyToCacheDirectory: true
                                                });
                                                if (!res.canceled && res.assets?.length) {
                                                    const asset = res.assets[0];
                                                    try {
                                                        const FSLegacy = require('expo-file-system/legacy');
                                                        if (FSLegacy?.readAsStringAsync) csvContent = await FSLegacy.readAsStringAsync(asset.uri);
                                                    } catch {}
                                                    if (!csvContent && asset.uri) {
                                                        const resp = await fetch(asset.uri);
                                                        csvContent = await resp.text();
                                                    }
                                                }
                                            }
                                            if (!csvContent) {
                                                csvContent = await ExpoClipboard.getStringAsync();
                                            }
                                            const parsed = parseSlotImportCSV(csvContent, selectedTournament?.budgetScale || 'L_TO_CR');
                                            if (parsed.mode === 'empty') {
                                                toast.warning('No Rows Found', 'Select a .csv file or copy Demo CSV rows to clipboard first.');
                                                return;
                                            }
                                            if (parsed.mode === 'slots') {
                                                for (const s of parsed.slots) {
                                                    await apiFetch(`/api/tournaments/${selectedTournament._id}/slots`, {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify(s)
                                                    });
                                                }
                                                toast.success('Slots Imported', `Imported ${parsed.slots.length} slots successfully!`);
                                            } else {
                                                const slotMap = new Map<string, any>(
                                                    slots.map(s => [String(s.name || '').trim().toLowerCase(), s])
                                                );
                                                const playerMap = new Map<string, any>(
                                                    players.map(p => [String(p.name || '').trim().toLowerCase(), p])
                                                );
                                                let createdSlotsCount = 0;
                                                let movedPlayersCount = 0;
                                                let createdPlayersCount = 0;
                                                const slotOrderCounters = new Map<string, number>();
                                                const fallbackSlot = selectedSlot && !selectedSlot.isDefaultUnsold && selectedSlot.slotType !== 'unsold'
                                                    ? selectedSlot
                                                    : null;

                                                for (const row of parsed.players) {
                                                    let targetSlot = fallbackSlot;
                                                    if (row.slotName) {
                                                        const key = row.slotName.toLowerCase();
                                                        targetSlot = slotMap.get(key) || null;
                                                        if (!targetSlot) {
                                                            const sRes = await apiFetch(`/api/tournaments/${selectedTournament._id}/slots`, {
                                                                method: 'POST',
                                                                headers: { 'Content-Type': 'application/json' },
                                                                body: JSON.stringify({
                                                                    name: row.slotName,
                                                                    role: row.category || 'All-Rounder',
                                                                    basePrice: row.basePrice ?? 20,
                                                                    order: slots.length + createdSlotsCount + 1
                                                                })
                                                            });
                                                            if (sRes.ok) {
                                                                targetSlot = await sRes.json();
                                                                if (targetSlot) {
                                                                    slotMap.set(key, targetSlot);
                                                                    createdSlotsCount++;
                                                                }
                                                            }
                                                        }
                                                    }

                                                    if (!targetSlot) continue;
                                                    const rowSlotOrder = slotOrderCounters.get(targetSlot._id) ?? 0;
                                                    slotOrderCounters.set(targetSlot._id, rowSlotOrder + 1);

                                                    const existingPlayer = playerMap.get(String(row.name || '').trim().toLowerCase());
                                                    const finalBasePrice = row.basePrice !== null
                                                        ? row.basePrice
                                                        : Number(existingPlayer?.basePrice ?? targetSlot?.basePrice ?? (isKtoL ? 20 : 100));

                                                    if (existingPlayer) {
                                                        const existingStats = existingPlayer.stats || {};
                                                        const nextCity = row.city || existingPlayer.city || existingStats.city || '';
                                                        await apiFetch(`/api/players/${existingPlayer._id}`, {
                                                            method: 'PUT',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({
                                                                slotId: targetSlot._id,
                                                                basePrice: finalBasePrice,
                                                                ...(row.category ? { category: row.category } : {}),
                                                                ...(row.age ? { age: row.age } : {}),
                                                                ...(row.battingStyle ? { battingStyle: row.battingStyle } : {}),
                                                                ...(row.bowlingStyle ? { bowlingStyle: row.bowlingStyle } : {}),
                                                                ...(row.mobile ? { mobile: row.mobile } : {}),
                                                                ...(row.cricHeroesProfileUrl ? { cricHeroesProfileUrl: row.cricHeroesProfileUrl } : {}),
                                                                ...(nextCity ? { city: nextCity } : {}),
                                                                stats: {
                                                                    matches: row.stats?.matches !== undefined ? row.stats.matches : (existingStats.matches || 0),
                                                                    runs: row.stats?.runs !== undefined ? row.stats.runs : (existingStats.runs || 0),
                                                                    wickets: row.stats?.wickets !== undefined ? row.stats.wickets : (existingStats.wickets || 0),
                                                                    economy: row.stats?.economy !== undefined ? row.stats.economy : (existingStats.economy || ''),
                                                                    city: nextCity,
                                                                    slotOrder: rowSlotOrder
                                                                }
                                                            })
                                                        });
                                                        movedPlayersCount++;
                                                    } else {
                                                        await apiFetch('/api/players', {
                                                            method: 'POST',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({
                                                                name: row.name,
                                                                category: row.category,
                                                                battingStyle: row.battingStyle,
                                                                bowlingStyle: row.bowlingStyle,
                                                                basePrice: finalBasePrice,
                                                                age: row.age,
                                                                city: row.city,
                                                                mobile: row.mobile,
                                                                cricHeroesProfileUrl: row.cricHeroesProfileUrl,
                                                                stats: { ...(row.stats || {}), slotOrder: rowSlotOrder },
                                                                slotId: targetSlot._id,
                                                                tournamentId: selectedTournament._id
                                                            })
                                                        });
                                                        createdPlayersCount++;
                                                    }
                                                }
                                                toast.success(
                                                    'Slot Import Complete',
                                                    `Moved ${movedPlayersCount}, added ${createdPlayersCount} player(s)!`
                                                );
                                            }
                                            fetchTournamentDetails(selectedTournament._id);
                                        } catch (err: any) {
                                            toast.error('Import Failed', err?.message || 'Could not import slots CSV.');
                                        }
                                    }}
                                >
                                    <Upload size={13} color="#6d28d9" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#6d28d9' }}>Import CSV</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10 }}
                                    onPress={async () => {
                                        const csv = buildSlotsAssignmentTemplateCSV(slots, allDisplayPlayers);
                                        await ExpoClipboard.setStringAsync(csv);
                                        toast.success('Demo CSV Copied', 'Tournament players & slot template copied to clipboard!');
                                    }}
                                >
                                    <FileText size={13} color={colors.subText} />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: colors.text }}>Demo CSV</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#0f172a', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10 }}
                                    onPress={() => setExportModalState({ visible: true, type: 'slots' })}
                                >
                                    <Download size={13} color="#fbbf24" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Export</Text>
                                </TouchableOpacity>
                            </View>

                            {/* Configured Slots List */}
                            <Text style={styles.listTitle}>Active Slots ({slots.length})</Text>
                            <Text style={styles.listHint}>Tap a slot to select target, inspect assigned players, and shift pool</Text>

                            {slots.length === 0 ? (
                                <View style={styles.emptySlotBox}>
                                    <Text style={styles.emptySlotText}>No slots created yet. Add one above to organize players into tier sets.</Text>
                                </View>
                            ) : (
                                slots.map(slot => {
                                    const isSelected = selectedSlot?._id === slot._id;
                                    const count = players.filter(p => p.slotId === slot._id).length;
                                    return (
                                        <TouchableOpacity
                                            key={slot._id}
                                            style={[styles.slotCard, isSelected && styles.slotCardActive]}
                                            onPress={() => setSelectedSlot(slot)}
                                            activeOpacity={0.8}
                                        >
                                            <View style={{ flex: 1 }}>
                                                <Text style={styles.slotName}>{slot.name}</Text>
                                                <View style={styles.slotMetaRow}>
                                                    <View style={[styles.slotPriceBadge, (slot.isDefaultUnsold || slot.slotType === 'unsold' || slot.basePrice == null) && { backgroundColor: '#fef3c7' }]}>
                                                        <Text style={[styles.slotPriceText, (slot.isDefaultUnsold || slot.slotType === 'unsold' || slot.basePrice == null) && { color: '#b45309' }]}>
                                                            {formatSlotBasePrices(slot, players.filter(p => p.slotId === slot._id || ((slot.isDefaultUnsold || slot.slotType === 'unsold') && p.status === 'unsold')))} Base
                                                        </Text>
                                                    </View>
                                                    <Text style={styles.slotSub}>{slot.role} • {count} Players</Text>
                                                </View>
                                            </View>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                {slot.isDefaultUnsold || slot.slotType === 'unsold' ? (
                                                    <View style={styles.reAuctionTag}>
                                                        <Text style={styles.reAuctionTagText}>DEFAULT RE-AUCTION</Text>
                                                    </View>
                                                ) : (
                                                    <>
                                                        {(() => {
                                                            const customSlotsList = slots.filter(s => !s.isDefaultUnsold && s.slotType !== 'unsold');
                                                            const cIdx = customSlotsList.findIndex(cs => cs._id === slot._id);
                                                            return (
                                                                <>
                                                                    <TouchableOpacity
                                                                        disabled={cIdx <= 0}
                                                                        onPress={() => handleReorderSlotsMobile(cIdx, cIdx - 1)}
                                                                        style={[styles.deleteIcon, { backgroundColor: isDark ? '#1e1b4b' : '#f5f3ff', borderColor: isDark ? '#4c1d95' : '#ddd6fe', borderWidth: 1, borderRadius: 8, opacity: cIdx <= 0 ? 0.35 : 1 }]}
                                                                        accessibilityLabel="Move Slot Up"
                                                                    >
                                                                        <ArrowUp size={13} color={isDark ? '#c4b5fd' : '#6d28d9'} />
                                                                    </TouchableOpacity>
                                                                    <TouchableOpacity
                                                                        disabled={cIdx === -1 || cIdx >= customSlotsList.length - 1}
                                                                        onPress={() => handleReorderSlotsMobile(cIdx, cIdx + 1)}
                                                                        style={[styles.deleteIcon, { backgroundColor: isDark ? '#1e1b4b' : '#f5f3ff', borderColor: isDark ? '#4c1d95' : '#ddd6fe', borderWidth: 1, borderRadius: 8, opacity: (cIdx === -1 || cIdx >= customSlotsList.length - 1) ? 0.35 : 1 }]}
                                                                        accessibilityLabel="Move Slot Down"
                                                                    >
                                                                        <ArrowDown size={13} color={isDark ? '#c4b5fd' : '#6d28d9'} />
                                                                    </TouchableOpacity>
                                                                </>
                                                            );
                                                        })()}
                                                        <TouchableOpacity
                                                            onPress={() => handleStartEditSlot(slot)}
                                                            style={[styles.deleteIcon, { backgroundColor: isDark ? '#1a1429' : '#eef2ff', borderColor: isDark ? '#4c1d95' : '#c7d2fe', borderWidth: 1, borderRadius: 8 }]}
                                                            accessibilityLabel="Edit Slot"
                                                        >
                                                            <Edit2 size={13} color={isDark ? '#a78bfa' : '#4338ca'} />
                                                        </TouchableOpacity>
                                                        <TouchableOpacity
                                                            onPress={() => handleDeleteSlot(slot._id, slot.name)}
                                                            style={styles.deleteIcon}
                                                            accessibilityLabel="Delete Slot"
                                                        >
                                                            <Trash2 size={13} color="#dc2626" />
                                                        </TouchableOpacity>
                                                    </>
                                                )}
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })
                            )}

                            {/* Active Target Slot Management Panel */}
                            {selectedSlot ? (
                                <View style={styles.slotTargetPanel}>
                                    <View style={styles.slotTargetHeader}>
                                        <View style={{ flex: 1, marginRight: 8 }}>
                                            <Text style={styles.slotTargetLabel}>ACTIVE TARGET SLOT</Text>
                                            <Text style={styles.slotTargetTitle}>{selectedSlot.name}</Text>
                                            <Text style={styles.slotTargetSub}>
                                                {(selectedSlot.isDefaultUnsold || selectedSlot.slotType === 'unsold' || selectedSlot.basePrice == null)
                                                    ? 'Base price is NOT auto-set — each player keeps their own base price'
                                                    : `Shifting players here auto-sets base price to ${formatPrice(selectedSlot.basePrice)}`}
                                            </Text>
                                        </View>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                            {!(selectedSlot.isDefaultUnsold || selectedSlot.slotType === 'unsold') && (
                                                <TouchableOpacity
                                                    onPress={() => handleStartEditSlot(selectedSlot)}
                                                    style={{ padding: 8, borderRadius: 10, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: isDark ? '#4c1d95' : '#ddd6fe' }}
                                                >
                                                    <Edit2 size={14} color={isDark ? '#a78bfa' : '#4338ca'} />
                                                </TouchableOpacity>
                                            )}
                                            <View style={styles.slotTargetPriceBox}>
                                                {(() => {
                                                    const selBase = formatSlotBasePrices(selectedSlot, assignedPlayersInSelectedSlot);
                                                    const isUnsold = selectedSlot.isDefaultUnsold || selectedSlot.slotType === 'unsold' || selectedSlot.basePrice == null;
                                                    if (isUnsold && !selBase.includes('₹')) {
                                                        return (
                                                            <>
                                                                <Text style={[styles.slotTargetPriceVal, { fontSize: 12, color: '#b45309' }]}>Per</Text>
                                                                <Text style={[styles.slotTargetPriceUnit, { color: '#b45309' }]}>Player</Text>
                                                            </>
                                                        );
                                                    }
                                                    return <Text style={[styles.slotTargetPriceVal, selBase.includes('/') && { fontSize: 11, textAlign: 'right' }]}>{selBase}</Text>;
                                                })()}
                                            </View>
                                        </View>
                                    </View>

                                    {/* Assigned Players */}
                                    <Text style={[styles.listTitle, { marginTop: 14, fontSize: 12 }]}>
                                        Assigned Players in Slot ({assignedPlayersInSelectedSlot.length})
                                    </Text>
                                    {assignedPlayersInSelectedSlot.length === 0 ? (
                                        <View style={styles.emptySlotBox}>
                                            <Text style={styles.emptySlotText}>No players shifted into this slot yet. Shift players from pending pool below.</Text>
                                        </View>
                                    ) : (
                                        <DraggableReorderList
                                            data={assignedPlayersInSelectedSlot}
                                            keyExtractor={(p: any) => p._id}
                                            onDragActiveChange={setIsDraggingReorder}
                                            onReorder={handleReorderSlotPlayersMobile}
                                            renderItem={({ item: p, index: idx, isDragging, dragHandlers }) => (
                                                <View style={[styles.assignedPlayerRow, isDragging && { borderColor: '#7c3aed', backgroundColor: isDark ? '#2e1065' : '#f5f3ff' }]}>
                                                    <View {...dragHandlers} style={{ paddingVertical: 6, paddingHorizontal: 4, marginRight: 4, justifyContent: 'center', alignItems: 'center' }}>
                                                        <GripVertical size={16} color={isDragging ? '#7c3aed' : colors.textMuted} />
                                                    </View>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginRight: 6 }}>
                                                        <TouchableOpacity
                                                            onPress={() => handleReorderSlotPlayersMobile(idx, idx - 1)}
                                                            disabled={idx === 0}
                                                            style={{ padding: 4, borderRadius: 6, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, opacity: idx === 0 ? 0.3 : 1 }}
                                                        >
                                                            <ArrowUp size={11} color={colors.textSecondary} />
                                                        </TouchableOpacity>
                                                        <TouchableOpacity
                                                            onPress={() => handleReorderSlotPlayersMobile(idx, idx + 1)}
                                                            disabled={idx === assignedPlayersInSelectedSlot.length - 1}
                                                            style={{ padding: 4, borderRadius: 6, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, opacity: idx === assignedPlayersInSelectedSlot.length - 1 ? 0.3 : 1 }}
                                                        >
                                                            <ArrowDown size={11} color={colors.textSecondary} />
                                                        </TouchableOpacity>
                                                    </View>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={styles.assignedPlayerName}>{idx + 1}. {p.name}{p.status === 'sold' ? ' (SOLD)' : ''}</Text>
                                                        <Text style={styles.assignedPlayerMeta}>{p.category} • Base: {formatPrice(p.basePrice)}</Text>
                                                    </View>
                                                    <TouchableOpacity
                                                        onPress={() => handleRemovePlayerFromSlot(p)}
                                                        style={styles.removeSlotBtn}
                                                    >
                                                        <Text style={styles.removeSlotBtnText}>Remove</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            )}
                                        />
                                    )}

                                    {/* Pending Players Pool */}
                                    <View style={{ marginTop: 16 }}>
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                            <Text style={[styles.listTitle, { fontSize: 12, marginBottom: 0 }]}>
                                                Pending Players Pool ({pendingUnslottedPlayers.length})
                                            </Text>
                                            <View style={styles.alreadyShiftedBadge}>
                                                <Text style={styles.alreadyShiftedText}>
                                                    {players.filter(p => p.slotId).length} Already Shifted
                                                </Text>
                                            </View>
                                        </View>

                                        {/* Search & Filter */}
                                        <View style={styles.searchBarContainer}>
                                            <Search size={14} color="#94a3b8" />
                                            <TextInput
                                                style={styles.searchInput}
                                                placeholder="Search unslotted player..."
                                                placeholderTextColor="#94a3b8"
                                                value={slotSearchQuery}
                                                onChangeText={setSlotSearchQuery}
                                            />
                                        </View>

                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipScroll}>
                                            {['ALL', 'Batsman', 'Bowler', 'All-Rounder', 'Wicket Keeper'].map(role => (
                                                <TouchableOpacity
                                                    key={role}
                                                    style={[styles.filterChip, slotRoleFilter === role && styles.filterChipActivePurple]}
                                                    onPress={() => setSlotRoleFilter(role)}
                                                >
                                                    <Text style={[styles.filterChipText, slotRoleFilter === role && { color: '#7c3aed', fontWeight: '900' }]}>
                                                        {role === 'ALL' ? 'All Roles' : role.split(' ')[0]}
                                                    </Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>

                                        {pendingUnslottedPlayers.length === 0 ? (
                                            <View style={styles.emptySlotBox}>
                                                <Text style={styles.emptySlotText}>
                                                    {players.filter(p => !p.slotId && !p.isCaptain && p.status !== 'sold').length === 0
                                                        ? '🎉 All players have been shifted to slots!'
                                                        : 'No unassigned players match this search/filter.'}
                                                </Text>
                                            </View>
                                        ) : (
                                            pendingUnslottedPlayers.map(p => (
                                                <View key={p._id} style={styles.unassignedPlayerRow}>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={styles.assignedPlayerName}>{p.name}</Text>
                                                        <Text style={styles.assignedPlayerMeta}>{p.category} • Current: ₹{p.basePrice || 0} {smallUnit}</Text>
                                                    </View>
                                                    <TouchableOpacity
                                                        onPress={() => handleShiftPlayerToSlot(p, selectedSlot)}
                                                        style={styles.shiftBtn}
                                                    >
                                                        <Text style={styles.shiftBtnText}>Shift to Slot</Text>
                                                        <ArrowRight size={12} color="#ffffff" />
                                                    </TouchableOpacity>
                                                </View>
                                            ))
                                        )}
                                    </View>
                                </View>
                            ) : null}
                        </View>
                    )}

                    {/* ========================================================================= */}
                    {/* TAB 6: SPECTATOR ANALYTICS */}
                    {/* ========================================================================= */}
                    {activeTab === 'analytics' && selectedTournament && (
                        <SpectatorAnalyticsModal
                            embedded={true}
                            visible={true}
                            tournamentId={selectedTournament._id}
                            tournamentName={selectedTournament.name}
                            tournaments={tournaments}
                            onSelectTournament={(t) => setSelectedTournament(t)}
                        />
                    )}

                    {/* ========================================================================= */}
                    {/* TAB 5: CREDENTIALS (TEAM OWNERS & AUCTIONEER LOGINS) */}
                    {/* ========================================================================= */}
                    {activeTab === 'credentials' && (
                        <View>
                            <View style={[styles.scopeBanner, { backgroundColor: isDark ? '#1c1917' : '#fffbeb', borderColor: isDark ? '#d97706' : '#fde68a' }]}>
                                <KeyRound size={14} color="#d97706" />
                                <Text style={[styles.scopeBannerText, { color: '#92400e' }]} numberOfLines={1}>
                                    Manage Logins for: <Text style={{ fontWeight: '900' }}>{selectedTournament?.name}</Text>
                                </Text>
                            </View>

                            {/* Share Links Card */}
                            <View style={styles.shareLinksCard}>
                                <Text style={styles.formTitle}>QUICK SHARE & ACCESS LINKS</Text>

                                <View style={styles.linkRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.linkTitle}>Public Live Stream URL</Text>
                                        <Text style={styles.linkSub} numberOfLines={1}>{spectatorUrl}</Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.copyBtn}
                                        onPress={() => handleCopyDetails('Public Live URL', buildPublicAuctionShareMessage(selectedTournament, spectatorUrl), 'spectator')}
                                    >
                                        <Copy size={13} color="#2563eb" />
                                        <Text style={styles.copyBtnText}>
                                            {copiedKey === 'spectator' ? 'Copied' : 'Copy'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>

                                <View style={[styles.linkRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.linkTitle}>Player Self-Registration URL</Text>
                                        <Text style={styles.linkSub} numberOfLines={1}>{registrationUrl}</Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.copyBtn}
                                        onPress={() => handleCopyDetails('Player Registration URL', buildPlayerRegShareMessage(selectedTournament, registrationUrl), 'register')}
                                    >
                                        <Copy size={13} color="#2563eb" />
                                        <Text style={styles.copyBtnText}>
                                            {copiedKey === 'register' ? 'Copied' : 'Copy'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Add / Manage Credentials Button */}
                            <TouchableOpacity
                                style={[styles.addBtn, { backgroundColor: '#d97706', marginBottom: 16 }]}
                                onPress={() => setCredentialsModalVisible(true)}
                            >
                                <Plus size={14} color="#ffffff" />
                                <Text style={styles.addBtnText}>+ Add / Edit Tournament Credential</Text>
                            </TouchableOpacity>

                            <Text style={styles.listTitle}>Registered Credentials ({credentialsList.length})</Text>
                            <Text style={styles.listHint}>
                                Owners: {credentialsList.filter(c => c.role === 'team_owner').length} • Auctioneers: {credentialsList.filter(c => c.role === 'auctioneer').length} • Members: {credentialsList.filter(c => c.role === 'viewer').length}
                            </Text>

                            {credentialsList.length === 0 ? (
                                <View style={styles.emptySlotBox}>
                                    <Text style={styles.emptySlotText}>No credentials registered yet. Click the button above to add team owner and auctioneer logins.</Text>
                                </View>
                            ) : (
                                credentialsList.map(cred => {
                                    const isAuctioneer = cred.role === 'auctioneer';
                                    const isViewer = cred.role === 'viewer';
                                    const pwShown = !!showPasswords[cred._id];

                                    return (
                                        <View key={cred._id} style={styles.card}>
                                            <View style={styles.cardHeader}>
                                                <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                        <Text style={styles.cardTitle}>
                                                            {isAuctioneer ? 'Official Auctioneer' : isViewer ? (cred.name || cred.username || 'Member / Viewer') : (cred.teamName || 'Team Owner')}
                                                        </Text>
                                                        <View style={{
                                                            backgroundColor: isAuctioneer ? (isDark ? '#172554' : '#eff6ff') : isViewer ? (isDark ? '#0f291e' : '#ecfdf5') : (isDark ? '#1c1917' : '#fef3c7'),
                                                            paddingHorizontal: 6,
                                                            paddingVertical: 2,
                                                            borderRadius: 4
                                                        }}>
                                                            <Text style={{
                                                                fontSize: 9,
                                                                fontWeight: '900',
                                                                color: isAuctioneer ? '#1d4ed8' : isViewer ? '#047857' : '#92400e'
                                                            }}>
                                                                {isAuctioneer ? 'AUCTIONEER' : isViewer ? 'MEMBER' : 'TEAM OWNER'}
                                                            </Text>
                                                        </View>
                                                    </View>

                                                    {!isAuctioneer && cred.captainName && (
                                                        <Text style={styles.cardSub}>
                                                            Captain: {cred.captainName} (Fee: {formatPrice(cred.captainPrice || (isKtoL ? 3 : 15))})
                                                        </Text>
                                                    )}

                                                    {/* Credentials strip */}
                                                    <View style={styles.credDetailsBox}>
                                                        <Text style={styles.credText}>
                                                            Username: <Text style={{ fontWeight: '800', color: colors.text }}>{cred.username}</Text>
                                                        </Text>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                                                            <Text style={styles.credText}>
                                                                Passcode: <Text style={{ fontWeight: '800', color: colors.text }}>
                                                                    {pwShown ? (cred.plainPassword || '••••••••') : '••••••••'}
                                                                </Text>
                                                            </Text>
                                                            <TouchableOpacity
                                                                onPress={() => handleTogglePassword(cred._id)}
                                                                style={{ padding: 2 }}
                                                            >
                                                                {pwShown ? (
                                                                    <EyeOff size={13} color="#64748b" />
                                                                ) : (
                                                                    <Eye size={13} color="#64748b" />
                                                                )}
                                                            </TouchableOpacity>
                                                        </View>
                                                    </View>
                                                </View>

                                                <View style={{ gap: 6, alignItems: 'flex-end' }}>
                                                    <TouchableOpacity
                                                        style={[styles.copyBtn, { backgroundColor: isDark ? '#172554' : '#eff6ff', borderColor: isDark ? '#1e40af' : '#bfdbfe' }]}
                                                        onPress={() => {
                                                            setInitialEditCred(cred);
                                                            setCredentialsModalVisible(true);
                                                        }}
                                                    >
                                                        <Edit2 size={12} color="#2563eb" />
                                                        <Text style={styles.copyBtnText}>Edit</Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        style={styles.copyBtn}
                                                        onPress={() => handleCopyDetails(
                                                            `${cred.username} Credentials`,
                                                            `User: ${cred.username}\nPass: ${cred.plainPassword || ''}`,
                                                            cred._id
                                                        )}
                                                    >
                                                        <Copy size={12} color="#2563eb" />
                                                        <Text style={styles.copyBtnText}>
                                                            {copiedKey === cred._id ? 'Copied' : 'Copy'}
                                                        </Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        style={[styles.copyBtn, { backgroundColor: isDark ? '#2d1215' : '#fef2f2', borderColor: isDark ? '#7f1d1d' : '#fecaca' }]}
                                                        onPress={() => {
                                                            Alert.alert(
                                                                'Delete Credential',
                                                                `Delete login "${cred.username}" permanently?`,
                                                                [
                                                                    { text: 'Cancel', style: 'cancel' },
                                                                    {
                                                                        text: 'Delete',
                                                                        style: 'destructive',
                                                                        onPress: async () => {
                                                                            try {
                                                                                const res = await apiFetch(`/api/tournaments/${selectedTournament?._id}/credentials/${cred._id}`, {
                                                                                    method: 'DELETE'
                                                                                });
                                                                                if (res.ok) {
                                                                                    setCredentialsList(prev => prev.filter(c => c._id !== cred._id));
                                                                                    toast.success('Deleted', `Removed "${cred.username}".`);
                                                                                    if (selectedTournament?._id) fetchTournamentDetails(selectedTournament._id);
                                                                                } else {
                                                                                    const err = await res.json().catch(() => ({}));
                                                                                    toast.error('Delete Failed', err.message || 'Could not delete credential.');
                                                                                }
                                                                            } catch (err: any) {
                                                                                toast.error('Error', err.message || 'Network error.');
                                                                            }
                                                                        }
                                                                    }
                                                                ]
                                                            );
                                                        }}
                                                    >
                                                        <Trash2 size={12} color="#dc2626" />
                                                        <Text style={[styles.copyBtnText, { color: '#dc2626' }]}>Delete</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            </View>
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    )}

                    {/* ========================================================================= */}
                    {/* TAB 6: TRADES & INJURY REPLACEMENTS */}
                    {/* ========================================================================= */}
                    {activeTab === 'transfers' && (
                        <View>
                            <View style={[styles.scopeBanner, { backgroundColor: isDark ? '#1a1429' : '#eef2ff', borderColor: isDark ? '#4c1d95' : '#c7d2fe' }]}>
                                <ArrowLeftRight size={14} color={isDark ? '#a78bfa' : '#4f46e5'} />
                                <Text style={[styles.scopeBannerText, { color: isDark ? '#c4b5fd' : '#3730a3' }]} numberOfLines={1}>
                                    Trades & Replacements for: <Text style={{ fontWeight: '900' }}>{selectedTournament?.name}</Text>
                                </Text>
                            </View>

                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.listTitle}>Transfer Events ({transfers.length})</Text>
                                    <Text style={styles.listHint}>Post-auction trades & injury substitutions</Text>
                                </View>
                                <TouchableOpacity
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#4f46e5', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 }}
                                    onPress={() => setTradeModalVisible(true)}
                                >
                                    <ArrowLeftRight size={14} color="#ffffff" />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#ffffff' }}>Execute Trade</Text>
                                </TouchableOpacity>
                            </View>

                            {/* KPI Metrics */}
                            <View style={styles.kpiGrid}>
                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>TOTAL TRANSFERS</Text>
                                        <ArrowLeftRight size={14} color="#4f46e5" />
                                    </View>
                                    <Text style={styles.kpiValue}>{transfers.length}</Text>
                                    <Text style={styles.kpiSub}>Recorded actions</Text>
                                </View>

                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>TRADES</Text>
                                        <Shield size={14} color="#2563eb" />
                                    </View>
                                    <Text style={[styles.kpiValue, { color: '#4f46e5' }]}>
                                        {transfers.filter(t => t.type === 'trade').length}
                                    </Text>
                                    <Text style={styles.kpiSub}>Franchise swaps</Text>
                                </View>

                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>INJURY SUBS</Text>
                                        <HeartPulse size={14} color="#e11d48" />
                                    </View>
                                    <Text style={[styles.kpiValue, { color: '#e11d48' }]}>
                                        {transfers.filter(t => t.type === 'injury_replacement' || t.type === 'replacement').length}
                                    </Text>
                                    <Text style={styles.kpiSub}>From unsold pool</Text>
                                </View>

                                <View style={styles.kpiCard}>
                                    <View style={styles.kpiHeader}>
                                        <Text style={styles.kpiLabel}>RECOVERIES</Text>
                                        <RefreshCw size={14} color="#d97706" />
                                    </View>
                                    <Text style={[styles.kpiValue, { color: '#d97706' }]}>
                                        {transfers.filter(t => t.type === 'injury_recovered').length}
                                    </Text>
                                    <Text style={styles.kpiSub}>Back in unsold</Text>
                                </View>
                            </View>

                            {/* Transfers Feed */}
                            {transfers.length === 0 ? (
                                <View style={styles.emptySlotBox}>
                                    <ArrowLeftRight size={32} color="#cbd5e1" style={{ marginBottom: 8 }} />
                                    <Text style={styles.emptySlotText}>No trades or player replacements recorded yet.</Text>
                                    <Text style={[styles.listHint, { textAlign: 'center', marginTop: 4 }]}>
                                        When players are replaced due to injury or traded between teams, they will appear here.
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() => setTradeModalVisible(true)}
                                        style={{ marginTop: 12, backgroundColor: '#4f46e5', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 }}
                                    >
                                        <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>Execute First Trade</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                transfers.map((tx) => {
                                    const isInjury = tx.type === 'injury_replacement' || tx.type === 'replacement';
                                    const isRecovery = tx.type === 'injury_recovered';
                                    const isTrade = tx.type === 'trade' || (!isInjury && !isRecovery && tx.teamAName);
                                    const dateStr = (tx.timestamp || tx.createdAt) ? new Date(tx.timestamp || tx.createdAt).toLocaleString('en-IN', {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    }) : 'Recent';

                                    if (isInjury) {
                                        return (
                                            <View key={tx.id || tx._id} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: '#e11d48', marginBottom: 12 }]}>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                        <View style={{ backgroundColor: '#ffe4e6', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                                            <HeartPulse size={11} color="#e11d48" />
                                                            <Text style={{ color: '#e11d48', fontSize: 10, fontWeight: '800' }}>INJURY REPLACEMENT</Text>
                                                        </View>
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0f172a' }}>{tx.teamName}</Text>
                                                    </View>
                                                    <Text style={{ fontSize: 10, color: '#94a3b8' }}>{dateStr}</Text>
                                                </View>

                                                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 6 }}>
                                                    {/* Injured Out */}
                                                    <View style={{ flex: 1, backgroundColor: '#fff1f2', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#fecdd3' }}>
                                                        <Text style={{ fontSize: 9, fontWeight: '900', color: '#be123c' }}>OUT (INJURED)</Text>
                                                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a', marginTop: 2 }}>{tx.injuredPlayerName}</Text>
                                                        <Text style={{ fontSize: 10, color: '#16a34a', fontWeight: '700', marginTop: 2 }}>
                                                            Refund: +₹{tx.refundAmount || tx.injuredPlayerPrice || 0} {smallUnit}
                                                        </Text>
                                                    </View>

                                                    {/* Replacement In */}
                                                    <View style={{ flex: 1, backgroundColor: '#f0fdf4', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#bbf7d0' }}>
                                                        <Text style={{ fontSize: 9, fontWeight: '900', color: '#15803d' }}>IN (NEW SQUAD)</Text>
                                                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a', marginTop: 2 }}>{tx.replacementPlayerName}</Text>
                                                        <Text style={{ fontSize: 10, color: '#dc2626', fontWeight: '700', marginTop: 2 }}>
                                                            Fee: -₹{tx.replacementFee || tx.replacementPlayerPrice || 0} {smallUnit}
                                                        </Text>
                                                    </View>
                                                </View>

                                                <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '600', marginTop: 4 }}>
                                                    Purse re-balanced for {tx.teamName}
                                                </Text>
                                            </View>
                                        );
                                    }

                                    if (isRecovery) {
                                        return (
                                            <View key={tx.id || tx._id} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: '#f59e0b', marginBottom: 12 }]}>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                        <View style={{ backgroundColor: '#fef3c7', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                                            <RefreshCw size={11} color="#d97706" />
                                                            <Text style={{ color: '#d97706', fontSize: 10, fontWeight: '800' }}>INJURY RECOVERED</Text>
                                                        </View>
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0f172a' }}>Moved to Unsold</Text>
                                                    </View>
                                                    <Text style={{ fontSize: 10, color: '#94a3b8' }}>{dateStr}</Text>
                                                </View>

                                                <View style={{ backgroundColor: '#fffbeb', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#fde68a', marginVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                                        {tx.playerImage ? (
                                                            <SafeImage uri={tx.playerImage} style={{ width: 38, height: 38, borderRadius: 8 }} previewable={true} previewTitle={tx.playerName} />
                                                        ) : (
                                                            <View style={{ width: 38, height: 38, borderRadius: 8, backgroundColor: '#fef3c7', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#fde68a' }}>
                                                                <Text style={{ fontSize: 14, fontWeight: '900', color: '#b45309' }}>
                                                                    {tx.playerName ? tx.playerName.charAt(0).toUpperCase() : 'P'}
                                                                </Text>
                                                            </View>
                                                        )}
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={{ fontSize: 9, fontWeight: '900', color: '#b45309', textTransform: 'uppercase' }}>
                                                                {tx.playerCategory || 'Player'}
                                                            </Text>
                                                            <Text style={{ fontSize: 13, fontWeight: '800', color: '#0f172a', marginTop: 1 }}>{tx.playerName}</Text>
                                                            <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '700', marginTop: 1 }}>
                                                                Base Price: ₹{tx.playerBasePrice || 0} {smallUnit}
                                                            </Text>
                                                        </View>
                                                    </View>
                                                    <View style={{ backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: '#bbf7d0' }}>
                                                        <Text style={{ fontSize: 9, fontWeight: '800', color: '#16a34a' }}>IN UNSOLD POOL</Text>
                                                    </View>
                                                </View>

                                                <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '600', marginTop: 4 }}>
                                                    {tx.note || 'Player recovered from injury and moved to Unsold pool for re-auction.'}
                                                </Text>
                                            </View>
                                        );
                                    }

                                    if (isTrade) {
                                        return (
                                            <View key={tx.id || tx._id} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: '#4f46e5', marginBottom: 12 }]}>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                        <View style={{ backgroundColor: '#eef2ff', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                                            <ArrowLeftRight size={11} color="#4f46e5" />
                                                            <Text style={{ color: '#4f46e5', fontSize: 10, fontWeight: '800' }}>TRADE</Text>
                                                        </View>
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0f172a' }}>
                                                            {tx.teamAName} ↔ {tx.teamBName}
                                                        </Text>
                                                    </View>
                                                    <Text style={{ fontSize: 10, color: '#94a3b8' }}>{dateStr}</Text>
                                                </View>

                                                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 6 }}>
                                                    <View style={{ flex: 1, backgroundColor: '#f8fafc', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }}>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                                                            {tx.teamALogo ? (
                                                                <SafeImage uri={tx.teamALogo} style={{ width: 16, height: 16, borderRadius: 4 }} previewable={true} previewTitle={tx.teamAName} />
                                                            ) : null}
                                                            <Text style={{ fontSize: 9, fontWeight: '900', color: '#2563eb', flexShrink: 1 }} numberOfLines={1}>{tx.teamAName}</Text>
                                                        </View>
                                                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a', marginTop: 2 }}>{tx.playerAName}</Text>
                                                        <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '600' }}>Sold: ₹{tx.playerAPrice || 0} {smallUnit}</Text>
                                                        <Text style={{ fontSize: 9, color: '#4f46e5', fontWeight: '800', marginTop: 3 }}>→ {tx.teamBName}</Text>
                                                    </View>

                                                    <View style={{ flex: 1, backgroundColor: '#f8fafc', borderRadius: 10, padding: 8, borderWidth: 1, borderColor: '#e2e8f0' }}>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                                                            {tx.teamBLogo ? (
                                                                <SafeImage uri={tx.teamBLogo} style={{ width: 16, height: 16, borderRadius: 4 }} previewable={true} previewTitle={tx.teamBName} />
                                                            ) : null}
                                                            <Text style={{ fontSize: 9, fontWeight: '900', color: '#059669', flexShrink: 1 }} numberOfLines={1}>{tx.teamBName}</Text>
                                                        </View>
                                                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a', marginTop: 2 }}>{tx.playerBName}</Text>
                                                        <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '600' }}>Sold: ₹{tx.playerBPrice || 0} {smallUnit}</Text>
                                                        <Text style={{ fontSize: 9, color: '#2563eb', fontWeight: '800', marginTop: 3 }}>→ {tx.teamAName}</Text>
                                                    </View>
                                                </View>

                                                {(() => {
                                                    const diff = tx.priceDifference !== undefined
                                                        ? Math.abs(tx.priceDifference)
                                                        : Math.abs((Number(tx.playerAPrice) || 0) - (Number(tx.playerBPrice) || 0));
                                                    const pA = Number(tx.playerAPrice) || 0;
                                                    const pB = Number(tx.playerBPrice) || 0;
                                                    const higherTeam = pA > pB ? tx.teamBName : tx.teamAName;
                                                    const refundedTeam = pA > pB ? tx.teamAName : tx.teamBName;
                                                    return (
                                                        <View style={{ marginTop: 5, paddingTop: 5, borderTopWidth: 1, borderColor: '#f1f5f9' }}>
                                                            <Text style={{ fontSize: 11, color: '#0f172a', fontWeight: '800' }}>
                                                                Price Differential: ₹{diff} {smallUnit}
                                                            </Text>
                                                            {diff > 0 && (
                                                                <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '700', marginTop: 1 }}>
                                                                    {refundedTeam} (+₹{diff}{smallUnit}) • {higherTeam} (-₹{diff}{smallUnit})
                                                                </Text>
                                                            )}
                                                            <Text style={{ fontSize: 10, color: '#059669', fontWeight: '800', marginTop: 2 }}>
                                                                ✓ Team purses successfully re-balanced
                                                            </Text>
                                                        </View>
                                                    );
                                                })()}
                                            </View>
                                        );
                                    }

                                    return null;
                                })
                            )}
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>

            {/* Team Squad Roster Modal */}
            <Modal
                visible={squadModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setSquadModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContainer}>
                        <View style={styles.modalHeader}>
                            <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                    <View style={styles.teamLogoBoxSmall}>
                                        <SafeImage
                                            uri={viewingSquadTeam?.logo}
                                            style={styles.teamLogoImg}
                                            fallback={<Text style={styles.teamLogoFallbackTextSmall}>{viewingSquadTeam?.shortName}</Text>}
                                            previewable={true}
                                            previewTitle={viewingSquadTeam?.name}
                                        />
                                    </View>
                                    <View>
                                        <Text style={styles.modalTitle}>{viewingSquadTeam?.name}</Text>
                                        <Text style={styles.modalSub}>
                                            Code: {viewingSquadTeam?.shortName} • {selectedTournament?.name}
                                        </Text>
                                    </View>
                                </View>
                            </View>
                            <TouchableOpacity onPress={() => setSquadModalVisible(false)} style={styles.modalCloseBtn}>
                                <X size={20} color="#64748b" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView scrollEnabled={!isDraggingReorder} style={styles.modalBody} showsVerticalScrollIndicator={false}>
                            {/* Financial Stats */}
                            <View style={styles.statsStrip}>
                                <Text style={styles.statItem}>Purse: <Text style={styles.statBold}>₹{viewingSquadTeam?.budget} {largeUnit}</Text></Text>
                                <Text style={styles.statItem}>Spent: <Text style={[styles.statBold, { color: '#dc2626' }]}>₹{viewingSquadTeam?.spent || 0} {largeUnit}</Text></Text>
                                <Text style={styles.statItem}>Remaining: <Text style={[styles.statBold, { color: '#16a34a' }]}>
                                    ₹{Math.max(0, (viewingSquadTeam?.budget || 100) - (viewingSquadTeam?.spent || 0)).toFixed(2)} {largeUnit}
                                </Text></Text>
                            </View>

                            {/* Retained Captain if applicable */}
                            {viewingSquadTeam?.isOwnerCaptain && (
                                <View style={[styles.captainBanner, { marginVertical: 12 }]}>
                                    <SafeImage
                                        uri={viewingSquadTeam?.captainPhoto}
                                        style={{ width: 28, height: 28, borderRadius: 14, marginRight: 8 }}
                                        previewable={true}
                                        previewTitle={viewingSquadTeam?.captainName || `${viewingSquadTeam?.name} Captain`}
                                        fallback={<Crown size={14} color="#b45309" />}
                                    />
                                    <View style={{ flex: 1, marginLeft: 6 }}>
                                        <Text style={{ fontSize: 11, fontWeight: '900', color: '#92400e' }}>
                                            RETAINED CAPTAIN: {viewingSquadTeam?.captainName || `${viewingSquadTeam?.name} Captain`}
                                        </Text>
                                        <Text style={{ fontSize: 10, color: '#b45309' }}>
                                            Price: {formatPrice(viewingSquadTeam?.captainPrice || (isKtoL ? 3 : 15))} (Auto-deducted)
                                        </Text>
                                    </View>
                                </View>
                            )}

                            {/* Acquired Players List */}
                            <Text style={[styles.listTitle, { marginTop: 12 }]}>
                                Acquired Players ({players.filter(p => p.soldToTeamId === viewingSquadTeam?._id || p.soldToTeamId === viewingSquadTeam?.id).length})
                            </Text>

                            {players.filter(p => p.soldToTeamId === viewingSquadTeam?._id || p.soldToTeamId === viewingSquadTeam?.id).length === 0 ? (
                                <View style={styles.emptySlotBox}>
                                    <Text style={styles.emptySlotText}>No auction players bought yet.</Text>
                                </View>
                            ) : (() => {
                                const sortedSquad = sortSoldPlayersChronologically(
                                    players.filter(p => p.soldToTeamId === viewingSquadTeam?._id || p.soldToTeamId === viewingSquadTeam?.id),
                                    viewingSquadTeam
                                );
                                return (
                                    <DraggableReorderList
                                        data={sortedSquad}
                                        keyExtractor={(p: any) => p._id}
                                        onDragActiveChange={setIsDraggingReorder}
                                        onReorder={(fromIdx, toIdx) => handleReorderTeamRosterMobile(sortedSquad, fromIdx, toIdx)}
                                        renderItem={({ item: p, index: idx, isDragging, dragHandlers }) => (
                                            <View style={[styles.squadPlayerCard, isDragging && { borderColor: '#2563eb', backgroundColor: isDark ? '#172554' : '#eff6ff' }]}>
                                                <View {...dragHandlers} style={{ paddingVertical: 6, paddingHorizontal: 4, marginRight: 4, justifyContent: 'center', alignItems: 'center' }}>
                                                    <GripVertical size={16} color={isDragging ? '#2563eb' : colors.textMuted} />
                                                </View>
                                                <View style={{ gap: 4, marginRight: 6 }}>
                                                    <TouchableOpacity
                                                        onPress={() => handleReorderTeamRosterMobile(sortedSquad, idx, idx - 1)}
                                                        disabled={idx === 0}
                                                        style={{ padding: 3, borderRadius: 5, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, opacity: idx === 0 ? 0.3 : 1 }}
                                                    >
                                                        <ArrowUp size={10} color={colors.textSecondary} />
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        onPress={() => handleReorderTeamRosterMobile(sortedSquad, idx, idx + 1)}
                                                        disabled={idx === sortedSquad.length - 1}
                                                        style={{ padding: 3, borderRadius: 5, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, opacity: idx === sortedSquad.length - 1 ? 0.3 : 1 }}
                                                    >
                                                        <ArrowDown size={10} color={colors.textSecondary} />
                                                    </TouchableOpacity>
                                                </View>
                                                <View style={{ width: 34, height: 34, borderRadius: 8, overflow: 'hidden', backgroundColor: '#f1f5f9', marginRight: 8, justifyContent: 'center', alignItems: 'center' }}>
                                                    <SafeImage
                                                        uri={p.image}
                                                        style={{ width: '100%', height: '100%' }}
                                                        previewable={true}
                                                        previewTitle={p.name}
                                                        fallback={<User size={16} color="#94a3b8" />}
                                                    />
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={styles.cardTitle}>{p.name}</Text>
                                                    <Text style={styles.cardSub}>{p.category} • {p.battingStyle || 'Right-Hand Bat'}</Text>
                                                </View>
                                                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                                    <View style={styles.soldPriceBadge}>
                                                        <Text style={styles.soldPriceText}>Sold: {formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)}</Text>
                                                    </View>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                        {p.status === 'injured' ? (
                                                            <View style={{ backgroundColor: '#ffe4e6', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                                                <HeartPulse size={11} color="#e11d48" />
                                                                <Text style={{ color: '#e11d48', fontSize: 10, fontWeight: '800' }}>INJURED</Text>
                                                            </View>
                                                        ) : (
                                                            <TouchableOpacity
                                                                onPress={() => {
                                                                    setReplaceTeam(viewingSquadTeam);
                                                                    setReplacePlayer(p);
                                                                    setReplaceModalVisible(true);
                                                                }}
                                                                style={{ backgroundColor: isDark ? '#1f1218' : '#fff1f2', borderColor: isDark ? '#881337' : '#fecdd3', borderWidth: 1, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                                                            >
                                                                <HeartPulse size={11} color={isDark ? '#fb7185' : '#e11d48'} />
                                                                <Text style={{ color: isDark ? '#fb7185' : '#e11d48', fontSize: 10, fontWeight: '800' }}>Replace</Text>
                                                            </TouchableOpacity>
                                                        )}
                                                        <TouchableOpacity
                                                            onPress={() => handleReleasePlayerToPending(p, viewingSquadTeam)}
                                                            style={{ backgroundColor: colors.cardAlt, borderColor: colors.border, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}
                                                        >
                                                            <RotateCcw size={11} color={colors.textSecondary} />
                                                            <Text style={{ color: colors.textSecondary, fontSize: 10, fontWeight: '800' }}>To Unsold</Text>
                                                        </TouchableOpacity>
                                                    </View>
                                                </View>
                                            </View>
                                        )}
                                    />
                                );
                            })()}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Tournament Hub Modal */}
            <TournamentHubModal
                visible={hubModalVisible}
                tournament={selectedTournament}
                onClose={() => setHubModalVisible(false)}
                onLaunchConsole={onLaunchConsole}
                onLaunchBiddingRoom={onLaunchBiddingRoom}
                onOpenSpectator={onOpenSpectator}
                onOpenPlayerRegistration={onOpenPlayerRegistration}
                onOpenManageCredentials={(t) => {
                    setSelectedTournament(t);
                    if (t?._id) fetchTournamentDetails(t._id);
                    setCredentialsModalVisible(true);
                }}
                onOpenRoster={() => setActiveTab('teams')}
                onEditTournament={handleOpenEditTournament}
                onDeleteTournament={handleDeleteTournament}
            />

            {/* Manage Credentials Modal */}
            <ManageCredentialsModal
                visible={credentialsModalVisible}
                tournament={selectedTournament}
                tournaments={tournaments}
                onSelectTournament={(t) => setSelectedTournament(t)}
                teams={teams}
                initialEditCred={initialEditCred}
                onUpdated={() => {
                    if (selectedTournament?._id) {
                        fetchTournamentDetails(selectedTournament._id);
                    }
                }}
                onClose={() => {
                    setCredentialsModalVisible(false);
                    setInitialEditCred(null);
                    if (selectedTournament?._id) {
                        fetchTournamentDetails(selectedTournament._id);
                    }
                }}
            />

            {/* Web-Parity Add / Edit Team Modal */}
            <AddTeamModal
                visible={addTeamModalVisible}
                onClose={() => {
                    setAddTeamModalVisible(false);
                    setEditingTeamData(null);
                }}
                tournamentId={selectedTournament?._id}
                tournament={selectedTournament}
                initialData={editingTeamData}
                isEdit={!!editingTeamData}
                onAdded={() => {
                    if (selectedTournament?._id) {
                        fetchTournamentDetails(selectedTournament._id);
                    }
                }}
            />

            {/* Web-Parity Add / Edit Player Modal (Manual + 1:1 Crop + Cricket Styles + CSV Feed Import) */}
            <AddPlayerModal
                visible={addPlayerModalVisible}
                onClose={() => {
                    setAddPlayerModalVisible(false);
                    setEditingPlayerData(null);
                }}
                tournamentId={selectedTournament?._id}
                tournament={selectedTournament}
                initialData={editingPlayerData}
                isEdit={!!editingPlayerData}
                onAdded={() => {
                    if (selectedTournament?._id) {
                        fetchTournamentDetails(selectedTournament._id);
                    }
                }}
            />

            {/* Injury Replacement Modal */}
            <ReplaceInjuredModal
                visible={replaceModalVisible}
                onClose={() => {
                    setReplaceModalVisible(false);
                    setReplacePlayer(null);
                    setReplaceTeam(null);
                }}
                tournament={selectedTournament}
                team={replaceTeam}
                preSelectedPlayer={replacePlayer}
                players={players}
                onReplaced={() => {
                    if (selectedTournament?._id) {
                        fetchTournamentDetails(selectedTournament._id);
                    }
                    setSquadModalVisible(false);
                }}
            />

            {/* Franchise Player Trade / Exchange Modal */}
            <TradePlayersModal
                visible={tradeModalVisible}
                onClose={() => setTradeModalVisible(false)}
                tournament={selectedTournament}
                teams={teams}
                players={players}
                onTraded={() => {
                    if (selectedTournament?._id) {
                        fetchTournamentDetails(selectedTournament._id);
                    }
                }}
            />

            {/* Interactive Export Center Modal */}
            <ExportReportModal
                visible={exportModalState.visible}
                onClose={() => setExportModalState(prev => ({ ...prev, visible: false }))}
                initialType={exportModalState.type}
                tournament={selectedTournament}
                teams={teams}
                players={allDisplayPlayers}
                slots={slots}
            />

            {/* Direct Sell Player to Team Modal */}
            <Modal
                visible={directSellModalVisible}
                animationType="fade"
                transparent={true}
                onRequestClose={() => setDirectSellModalVisible(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.modalOverlay}
                >
                    <View style={[styles.modalContainer, { maxWidth: 440 }]}>
                        <View style={styles.modalHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                <View style={[styles.editTourneyIconBox, { backgroundColor: '#ecfdf5' }]}>
                                    <Gavel size={18} color="#059669" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.modalTitle}>Direct Sell to Team</Text>
                                    <Text style={styles.modalSub} numberOfLines={1}>
                                        Assign pending player with custom price
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={() => setDirectSellModalVisible(false)} style={styles.modalCloseBtn}>
                                <X size={18} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                            {directSellPlayer && (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 14 }}>
                                    <View style={{ width: 48, height: 48, borderRadius: 10, overflow: 'hidden', backgroundColor: '#e2e8f0', justifyContent: 'center', alignItems: 'center' }}>
                                        <SafeImage
                                            uri={directSellPlayer.image}
                                            style={{ width: '100%', height: '100%' }}
                                            fallback={<User size={20} color="#94a3b8" />}
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#0f172a' }}>{directSellPlayer.name}</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748b', marginTop: 2 }}>
                                            {directSellPlayer.category} • Base: <Text style={{ color: '#2563eb', fontWeight: '800' }}>{formatPrice(directSellPlayer.basePrice || 0)}</Text>
                                        </Text>
                                    </View>
                                </View>
                            )}

                            {/* Team Selector */}
                            <Text style={styles.fieldLabel}>DESTINATION TEAM *</Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    {teams.map((t: any) => {
                                        const isSelected = directSellTeamId === t._id;
                                        const remaining = ((Number(t.budget) || 100) - (Number(t.spent) || 0)).toFixed(2);
                                        const tPlayers = players.filter((p: any) => p.soldToTeamId === t._id || p.soldToTeamId === t.id);
                                        const hasCap = t.isOwnerCaptain && !tPlayers.some((p: any) => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));
                                        const squadCount = tPlayers.length + (hasCap ? 1 : 0);
                                        const maxLimit = selectedTournament?.squadSizeLimit || 25;
                                        return (
                                            <TouchableOpacity
                                                key={t._id}
                                                onPress={() => setDirectSellTeamId(t._id)}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 8,
                                                    borderRadius: 10,
                                                    borderWidth: 1.5,
                                                    borderColor: isSelected ? '#059669' : '#e2e8f0',
                                                    backgroundColor: isSelected ? '#ecfdf5' : '#ffffff',
                                                    alignItems: 'center',
                                                    minWidth: 112
                                                }}
                                            >
                                                <Text style={{ fontSize: 12, fontWeight: '800', color: isSelected ? '#047857' : '#1e293b' }} numberOfLines={1}>
                                                    {t.name}
                                                </Text>
                                                <Text style={{ fontSize: 10, fontWeight: '600', color: isSelected ? '#059669' : '#64748b', marginTop: 2 }}>
                                                    ₹{remaining} {largeUnit} • {squadCount}/{maxLimit}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </ScrollView>

                            {/* Sold Price Input */}
                            <Text style={styles.fieldLabel}>SOLD PRICE ({smallUnit}) *</Text>
                            <View style={{ position: 'relative', marginBottom: 14 }}>
                                <TextInput
                                    style={[styles.input, { paddingRight: 45, fontWeight: '800' }]}
                                    value={directSellPrice}
                                    onChangeText={setDirectSellPrice}
                                    keyboardType="numeric"
                                    placeholder={`Price in ${smallUnit}`}
                                    placeholderTextColor="#94a3b8"
                                />
                                <Text style={{ position: 'absolute', right: 14, top: 12, fontSize: 12, fontWeight: '800', color: '#94a3b8' }}>
                                    {smallUnit}
                                </Text>
                            </View>

                            {directSellPrice !== '' && !isNaN(Number(directSellPrice)) && (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 8, backgroundColor: '#f0fdf4', borderRadius: 8, borderWidth: 1, borderColor: '#bbf7d0', marginBottom: 14 }}>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#166534' }}>Display Value:</Text>
                                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#15803d' }}>
                                        {formatPrice(Number(directSellPrice))}
                                    </Text>
                                </View>
                            )}
                        </ScrollView>

                        <View style={[styles.editModalFooter, { justifyContent: 'flex-end', gap: 10 }]}>
                            <TouchableOpacity
                                onPress={() => setDirectSellModalVisible(false)}
                                style={styles.editModalCancelBtn}
                            >
                                <Text style={styles.editModalCancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={handleConfirmDirectSell}
                                disabled={savingDirectSell || !directSellTeamId}
                                style={{
                                    backgroundColor: '#059669',
                                    paddingHorizontal: 18,
                                    paddingVertical: 10,
                                    borderRadius: 10,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                    opacity: savingDirectSell || !directSellTeamId ? 0.5 : 1
                                }}
                            >
                                {savingDirectSell ? (
                                    <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                    <>
                                        <Check size={14} color="#ffffff" />
                                        <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '800' }}>Confirm Sale</Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Edit Tournament Modal (1:1 Web Parity) */}
            <Modal
                visible={editTourneyModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setEditTourneyModalVisible(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.modalOverlay}
                >
                    <ToastOverlay isModal />
                    <View style={styles.modalContainer}>
                        {/* Fixed Header */}
                        <View style={styles.modalHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                <View style={styles.editTourneyIconBox}>
                                    <Trophy size={16} color="#2563eb" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.modalTitle}>
                                        {editingTourney ? 'Edit Tournament' : 'Create New Tournament'}
                                    </Text>
                                    <Text style={styles.modalSub} numberOfLines={1}>
                                        Set tournament rules and bidding format
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={() => setEditTourneyModalVisible(false)} style={styles.modalCloseBtn}>
                                <X size={18} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        {/* Smooth Scrollable Body */}
                        <ScrollView
                            style={styles.modalBody}
                            contentContainerStyle={{ paddingBottom: 24 }}
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                        >
                            {/* Tournament Logo (1:1 Frame) */}
                            <Text style={styles.fieldLabel}>TOURNAMENT LOGO (1:1 CROP & UPLOAD)</Text>
                            <View style={[styles.logoInputRow, { marginBottom: 12 }]}>
                                <View style={styles.logoPreviewBox}>
                                    <SafeImage
                                        uri={editTourneyLogo}
                                        style={styles.logoPreviewImg}
                                        previewable={true}
                                        previewTitle={editTourneyName || 'Tournament Logo'}
                                        fallback={<Trophy size={20} color="#94a3b8" />}
                                    />
                                </View>
                                <View style={{ flex: 1, gap: 4 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <TouchableOpacity style={styles.uploadBtnSmall} onPress={handlePickEditTourneyLogo}>
                                            <Upload size={13} color="#2563eb" />
                                            <Text style={styles.uploadBtnSmallText}>
                                                {editTourneyLogo ? 'Change Logo' : 'Upload Logo'}
                                            </Text>
                                        </TouchableOpacity>
                                        {editTourneyLogo ? (
                                            <TouchableOpacity onPress={() => setEditTourneyLogo('')}>
                                                <Text style={styles.clearLogoText}>✕ Remove Logo</Text>
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>
                                    <Text style={{ fontSize: 10, color: '#94a3b8', fontWeight: '500' }}>
                                        Square 1:1 image. Tap thumbnail to view full.
                                    </Text>
                                </View>
                            </View>

                            {/* 1. Tournament Name */}
                            <Text style={styles.fieldLabel}>TOURNAMENT NAME *</Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editTourneyName}
                                onChangeText={setEditTourneyName}
                                placeholder="e.g. IPL Season 2026"
                                placeholderTextColor="#94a3b8"
                            />

                            {/* 2. Start Date & Time */}
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.fieldLabel}>START DATE</Text>
                                    <TouchableOpacity
                                        style={[
                                            styles.modalInput,
                                            {
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                height: 38
                                            }
                                        ]}
                                        onPress={() => setShowDatePicker(true)}
                                        activeOpacity={0.7}
                                    >
                                        <Text style={{ fontSize: 13, fontWeight: '700', color: editTourneyStartDate ? '#0f172a' : '#94a3b8' }}>
                                            {editTourneyStartDate || 'Select Date'}
                                        </Text>
                                        <Calendar size={15} color="#2563eb" />
                                    </TouchableOpacity>
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.fieldLabel}>TIME</Text>
                                    <TouchableOpacity
                                        style={[
                                            styles.modalInput,
                                            {
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                height: 38
                                            }
                                        ]}
                                        onPress={() => setShowTimePicker(true)}
                                        activeOpacity={0.7}
                                    >
                                        <Text style={{ fontSize: 13, fontWeight: '700', color: editTourneyTime ? '#0f172a' : '#94a3b8' }}>
                                            {editTourneyTime || 'Select Time'}
                                        </Text>
                                        <Clock size={15} color="#2563eb" />
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* 3. Squad Size Limit per Team */}
                            <View style={styles.fieldHeaderRow}>
                                <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>SQUAD SIZE LIMIT PER TEAM *</Text>
                                <View style={styles.fixedAdminBadge}>
                                    <Text style={styles.fixedAdminText}>Fixed by Admin</Text>
                                </View>
                            </View>
                            <TextInput
                                style={[styles.modalInput, { fontWeight: '900', marginBottom: 3 }]}
                                value={editTourneySquadLimit}
                                onChangeText={setEditTourneySquadLimit}
                                keyboardType="numeric"
                                placeholder="e.g. 15, 18 or 25"
                                placeholderTextColor="#94a3b8"
                            />
                            <Text style={styles.fieldHelperNote}>
                                Strict roster capacity. Teams cannot buy players once limit is reached.
                            </Text>

                            {/* 3b. Per-City Player Limit per Team */}
                            <View style={[styles.fieldHeaderRow, { marginTop: 10 }]}>
                                <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>PER-CITY PLAYER LIMIT (PER TEAM)</Text>
                                <View style={styles.fixedAdminBadge}>
                                    <Text style={styles.fixedAdminText}>
                                        {editTourneyCityLimit ? `Max ${editTourneyCityLimit} / City` : 'Unlimited'}
                                    </Text>
                                </View>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                                <TouchableOpacity
                                    onPress={() => setEditTourneyCityLimit('')}
                                    style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 10,
                                        borderRadius: 10,
                                        backgroundColor: !editTourneyCityLimit ? '#4f46e5' : '#f1f5f9',
                                        borderWidth: 1,
                                        borderColor: !editTourneyCityLimit ? '#4f46e5' : '#e2e8f0'
                                    }}
                                >
                                    <Text style={{ fontSize: 11, fontWeight: '900', color: !editTourneyCityLimit ? '#ffffff' : '#475569' }}>
                                        Unlimited
                                    </Text>
                                </TouchableOpacity>
                                <TextInput
                                    style={[styles.modalInput, { flex: 1, fontWeight: '900', marginBottom: 0 }]}
                                    value={editTourneyCityLimit}
                                    onChangeText={setEditTourneyCityLimit}
                                    keyboardType="numeric"
                                    placeholder={`1 - ${parseInt(editTourneySquadLimit) || 25}`}
                                    placeholderTextColor="#94a3b8"
                                />
                            </View>
                            <Text style={styles.fieldHelperNote}>
                                Includes captain + bought players from same city. Leave empty for Unlimited.
                            </Text>

                            {/* 4. Auction Scale & Currency Unit */}
                            <View style={[styles.fieldHeaderRow, { marginTop: 10 }]}>
                                <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>AUCTION SCALE & CURRENCY UNIT *</Text>
                                <View style={styles.scaleTagBadge}>
                                    <Text style={styles.scaleTagText}>
                                        {editTourneyScale === 'K_TO_L' ? 'Thousands → Lakhs' : 'Lakhs → Crores'}
                                    </Text>
                                </View>
                            </View>
                            <View style={styles.richCardRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.richSelectCard,
                                        editTourneyScale === 'K_TO_L' && styles.richSelectCardPurple
                                    ]}
                                    onPress={() => handleSwitchEditScale('K_TO_L')}
                                    activeOpacity={0.8}
                                >
                                    <View style={styles.richCardTop}>
                                        <Text style={styles.richCardTitle}>Thousands to Lakhs</Text>
                                        <View style={[styles.unitPill, { backgroundColor: '#ede9fe' }]}>
                                            <Text style={[styles.unitPillText, { color: '#5b21b6' }]}>K → L</Text>
                                        </View>
                                    </View>
                                    <Text style={styles.richCardDesc}>
                                        Bids in <Text style={{ fontWeight: '800', color: '#7c3aed' }}>Thousands (K)</Text>, Purse in{' '}
                                        <Text style={{ fontWeight: '800', color: '#7c3aed' }}>Lakhs (L)</Text>. (Club scale)
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.richSelectCard,
                                        editTourneyScale === 'L_TO_CR' && styles.richSelectCardBlue
                                    ]}
                                    onPress={() => handleSwitchEditScale('L_TO_CR')}
                                    activeOpacity={0.8}
                                >
                                    <View style={styles.richCardTop}>
                                        <Text style={styles.richCardTitle}>Lakhs to Crores</Text>
                                        <View style={[styles.unitPill, { backgroundColor: '#dbeafe' }]}>
                                            <Text style={[styles.unitPillText, { color: '#1e40af' }]}>L → Cr</Text>
                                        </View>
                                    </View>
                                    <Text style={styles.richCardDesc}>
                                        Bids in <Text style={{ fontWeight: '800', color: '#2563eb' }}>Lakhs (L)</Text>, Purse in{' '}
                                        <Text style={{ fontWeight: '800', color: '#2563eb' }}>Crores (Cr)</Text>. (IPL scale)
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            {/* 5. Bidding Mode */}
                            <Text style={[styles.fieldLabel, { marginTop: 12 }]}>BIDDING MODE</Text>
                            <View style={styles.richCardRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.richSelectCard,
                                        editTourneyAuctionType === 'owner_driven' && styles.richSelectCardBlue
                                    ]}
                                    onPress={() => setEditTourneyAuctionType('owner_driven')}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.richCardTitle}>Team Owners Bid</Text>
                                    <Text style={[styles.richCardDesc, { marginTop: 3 }]}>
                                        Real-time mobile & web bids.
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.richSelectCard,
                                        editTourneyAuctionType === 'admin_driven' && styles.richSelectCardBlue
                                    ]}
                                    onPress={() => setEditTourneyAuctionType('admin_driven')}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.richCardTitle}>Admin Bids</Text>
                                    <Text style={[styles.richCardDesc, { marginTop: 3 }]}>
                                        Auctioneer enters bids manually.
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            {/* 6. Dynamic Bid Increment Slabs Section */}
                            <View style={styles.slabsBox}>
                                <View style={styles.slabsHeader}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <TrendingUp size={13} color="#2563eb" />
                                        <Text style={styles.slabsTitle}>BID INCREMENT SLABS</Text>
                                    </View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <TouchableOpacity
                                            style={styles.slabActionBtn}
                                            onPress={handleResetEditSlabs}
                                        >
                                            <RefreshCw size={10} color="#64748b" />
                                            <Text style={styles.slabActionText}>Reset</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[styles.slabActionBtn, { backgroundColor: '#dbeafe', borderColor: '#bfdbfe' }]}
                                            onPress={handleAddEditSlab}
                                        >
                                            <Plus size={10} color="#1d4ed8" />
                                            <Text style={[styles.slabActionText, { color: '#1d4ed8', fontWeight: '800' }]}>Add Slab</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                                <Text style={styles.slabsSub}>
                                    પ્રાઈઝ રેન્જ (From - To), યુનિટ ({editTourneyScale === 'K_TO_L' ? 'K / L' : 'L / Cr'}) અને વધારો (+₹ Increment & Unit) જાતે સેટ કરો:
                                </Text>

                                <View style={{ gap: 8 }}>
                                    {editTourneyBidRules.map((slab, idx) => {
                                        const isLast = idx === editTourneyBidRules.length - 1;
                                        const isUnlimited = Number(slab.upTo) >= 999999;
                                        const availableUnits: ('K' | 'L' | 'Cr')[] = editTourneyScale === 'K_TO_L' ? ['K', 'L'] : ['L', 'Cr'];
                                        const defaultUnit = editTourneyScale === 'K_TO_L' ? 'K' : 'L';
                                        const fromUnit = availableUnits.includes(slab.fromUnit) ? slab.fromUnit : (availableUnits.includes(slab.rangeUnit) ? slab.rangeUnit : defaultUnit);
                                        const toUnit = availableUnits.includes(slab.toUnit) ? slab.toUnit : (availableUnits.includes(slab.rangeUnit) ? slab.rangeUnit : defaultUnit);
                                        const incUnit = availableUnits.includes(slab.incrementUnit) ? slab.incrementUnit : defaultUnit;

                                        return (
                                            <View key={idx} style={styles.slabCardFull}>
                                                <View style={styles.slabCardHeaderRow}>
                                                    <View style={styles.slabIndexBadge}>
                                                        <Text style={styles.slabIndexText}>Slab #{idx + 1}</Text>
                                                    </View>
                                                    {editTourneyBidRules.length > 1 && (
                                                        <TouchableOpacity
                                                            onPress={() => handleRemoveEditSlab(idx)}
                                                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                                        >
                                                            <Trash2 size={13} color="#ef4444" />
                                                        </TouchableOpacity>
                                                    )}
                                                </View>

                                                {/* Range Row */}
                                                <View style={styles.slabSectionRow}>
                                                    <Text style={styles.slabFieldLabel}>PRICE RANGE (પ્રાઈઝ રેન્જ)</Text>
                                                    <View style={{ gap: 6 }}>
                                                        {/* From Group */}
                                                        <View style={styles.slabInputsGroup}>
                                                            <Text style={[styles.slabInputPrefix, { width: 34 }]}>From</Text>
                                                            <TextInput
                                                                style={styles.slabSmallInput}
                                                                keyboardType="decimal-pad"
                                                                value={slab.from !== undefined ? String(slab.from) : '0'}
                                                                onChangeText={(txt) => handleUpdateEditSlab(idx, 'from', txt.replace(/[^0-9.]/g, ''))}
                                                            />
                                                            <View style={styles.slabUnitPillsRow}>
                                                                {availableUnits.map(u => (
                                                                    <TouchableOpacity
                                                                        key={u}
                                                                        style={[
                                                                            styles.slabUnitPill,
                                                                            fromUnit === u && styles.slabUnitPillActive
                                                                        ]}
                                                                        onPress={() => handleUpdateEditSlab(idx, 'fromUnit', u)}
                                                                    >
                                                                        <Text style={[
                                                                            styles.slabUnitPillText,
                                                                            fromUnit === u && styles.slabUnitPillTextActive
                                                                        ]}>{u}</Text>
                                                                    </TouchableOpacity>
                                                                ))}
                                                            </View>
                                                        </View>

                                                        {/* To Group */}
                                                        <View style={styles.slabInputsGroup}>
                                                            <Text style={[styles.slabInputPrefix, { width: 34 }]}>To</Text>
                                                            <TextInput
                                                                style={styles.slabSmallInput}
                                                                keyboardType="decimal-pad"
                                                                placeholder={isLast ? "Above" : "Max"}
                                                                placeholderTextColor="#94a3b8"
                                                                value={isUnlimited ? '' : (slab.upTo !== undefined ? String(slab.upTo) : '')}
                                                                onChangeText={(txt) => {
                                                                    const cleaned = txt.replace(/[^0-9.]/g, '');
                                                                    handleUpdateEditSlab(idx, 'upTo', cleaned.trim() === '' ? 999999 : cleaned);
                                                                }}
                                                            />
                                                            <View style={styles.slabUnitPillsRow}>
                                                                {availableUnits.map(u => (
                                                                    <TouchableOpacity
                                                                        key={u}
                                                                        style={[
                                                                            styles.slabUnitPill,
                                                                            toUnit === u && styles.slabUnitPillActive
                                                                        ]}
                                                                        onPress={() => handleUpdateEditSlab(idx, 'toUnit', u)}
                                                                    >
                                                                        <Text style={[
                                                                            styles.slabUnitPillText,
                                                                            toUnit === u && styles.slabUnitPillTextActive
                                                                        ]}>{u}</Text>
                                                                    </TouchableOpacity>
                                                                ))}
                                                            </View>
                                                        </View>
                                                    </View>
                                                </View>

                                                {/* Increment Row */}
                                                <View style={styles.slabSectionRow}>
                                                    <Text style={styles.slabFieldLabel}>INCREMENT (વધારો +₹)</Text>
                                                    <View style={styles.slabInputsGroup}>
                                                        <Text style={[styles.slabInputPrefix, { color: '#059669', fontWeight: '900' }]}>+₹</Text>
                                                        <TextInput
                                                            style={[styles.slabSmallInput, { width: 64, color: '#059669' }]}
                                                            keyboardType="decimal-pad"
                                                            value={slab.increment !== undefined ? String(slab.increment) : ''}
                                                            onChangeText={(txt) => handleUpdateEditSlab(idx, 'increment', txt.replace(/[^0-9.]/g, ''))}
                                                        />
                                                        <View style={styles.slabUnitPillsRow}>
                                                            {availableUnits.map(u => (
                                                                <TouchableOpacity
                                                                    key={u}
                                                                    style={[
                                                                        styles.slabUnitPill,
                                                                        incUnit === u && styles.slabUnitPillActiveEmerald
                                                                    ]}
                                                                    onPress={() => handleUpdateEditSlab(idx, 'incrementUnit', u)}
                                                                >
                                                                    <Text style={[
                                                                        styles.slabUnitPillText,
                                                                        incUnit === u && styles.slabUnitPillTextActiveEmerald
                                                                    ]}>{u}</Text>
                                                                </TouchableOpacity>
                                                            ))}
                                                        </View>
                                                    </View>
                                                </View>
                                            </View>
                                        );
                                    })}
                                </View>
                            </View>
                        </ScrollView>

                        {/* Fixed Footer */}
                        <View style={styles.editModalFooter}>
                            <TouchableOpacity
                                style={styles.editModalCancelBtn}
                                onPress={() => setEditTourneyModalVisible(false)}
                                disabled={savingTourney}
                            >
                                <Text style={styles.editModalCancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.editModalSubmitBtn, savingTourney && { opacity: 0.6 }]}
                                onPress={handleSaveEditTournament}
                                disabled={savingTourney}
                            >
                                {savingTourney ? (
                                    <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                    <Text style={styles.editModalSubmitText}>
                                        {editingTourney ? 'Update Tournament' : 'Create Tournament'}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Date & Time Picker Modals for Tournament Start Date & Time */}
            <DatePickerModal
                visible={showDatePicker}
                currentDate={editTourneyStartDate}
                onSelect={(dateStr) => setEditTourneyStartDate(dateStr)}
                onClose={() => setShowDatePicker(false)}
            />

            <TimePickerModal
                visible={showTimePicker}
                currentTime={editTourneyTime}
                onSelect={(timeStr) => setEditTourneyTime(timeStr)}
                onClose={() => setShowTimePicker(false)}
            />

            {/* Edit Player Modal */}
            <Modal
                visible={editPlayerModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setEditPlayerModalVisible(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.modalOverlay}
                >
                    <ToastOverlay isModal />
                    <View style={styles.modalContainer}>
                        <View style={styles.modalHeader}>
                            <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <Text style={styles.modalTitle}>Edit Player Profile</Text>
                                    {editingPlayer?.isCaptain && (
                                        <View style={styles.captainPill}>
                                            <Crown size={10} color="#b45309" />
                                            <Text style={styles.captainPillText}>CAPTAIN</Text>
                                        </View>
                                    )}
                                </View>
                                <Text style={styles.modalSub}>{editingPlayer?.name} • {selectedTournament?.name}</Text>
                            </View>
                            <TouchableOpacity onPress={() => setEditPlayerModalVisible(false)} style={styles.modalCloseBtn}>
                                <X size={20} color="#64748b" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView
                            style={styles.modalBody}
                            contentContainerStyle={{ paddingBottom: 160 }}
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                        >
                            {/* Profile Image (1:1 Frame) */}
                            <Text style={styles.fieldLabel}>PLAYER PHOTO (1:1 CROP & UPLOAD)</Text>
                            <View style={[styles.logoInputRow, { marginBottom: 12 }]}>
                                <View style={styles.playerAvatarBox}>
                                    <SafeImage
                                        uri={editPlayerImage}
                                        style={styles.playerAvatarImg}
                                        fallback={<User size={22} color="#94a3b8" />}
                                    />
                                </View>
                                <View style={{ flex: 1, gap: 6 }}>
                                    <TouchableOpacity style={styles.uploadBtnSmall} onPress={handlePickEditPlayerImage}>
                                        <Camera size={13} color="#2563eb" />
                                        <Text style={styles.uploadBtnSmallText}>
                                            {editPlayerImage ? 'Change Photo (1:1)' : 'Upload Photo (1:1 Crop)'}
                                        </Text>
                                    </TouchableOpacity>
                                    {editPlayerImage ? (
                                        <TouchableOpacity onPress={() => setEditPlayerImage('')}>
                                            <Text style={styles.clearLogoText}>✕ Remove Photo</Text>
                                        </TouchableOpacity>
                                    ) : null}
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>FULL NAME *</Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editPlayerName}
                                onChangeText={setEditPlayerName}
                                placeholder="Player Full Name"
                                placeholderTextColor="#94a3b8"
                            />

                            <Text style={styles.fieldLabel}>CATEGORY / ROLE *</Text>
                            <View style={styles.pickerRow}>
                                {['Batsman', 'Bowler', 'All-Rounder', 'Wicket Keeper'].map(cat => (
                                    <TouchableOpacity
                                        key={cat}
                                        style={[styles.catPick, editPlayerCategory === cat && styles.catPickActive]}
                                        onPress={() => setEditPlayerCategory(cat)}
                                    >
                                        <Text style={[styles.catPickText, editPlayerCategory === cat && styles.catPickTextActive]}>
                                            {cat.split(' ')[0]}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <Text style={styles.fieldLabel}>BATTING STYLE</Text>
                            <View style={styles.pickerRow}>
                                {['Right-Hand Bat', 'Left-Hand Bat'].map(b => (
                                    <TouchableOpacity
                                        key={b}
                                        style={[styles.catPick, editPlayerBattingStyle === b && styles.catPickActive]}
                                        onPress={() => setEditPlayerBattingStyle(b)}
                                    >
                                        <Text style={[styles.catPickText, editPlayerBattingStyle === b && styles.catPickTextActive]}>
                                            {b}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <Text style={styles.fieldLabel}>BOWLING STYLE</Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editPlayerBowlingStyle}
                                onChangeText={setEditPlayerBowlingStyle}
                                placeholder="e.g. Right-Arm Fast / Off Spin"
                                placeholderTextColor="#94a3b8"
                            />

                            <Text style={styles.fieldLabel}>
                                {editingPlayer?.isCaptain ? `RETAINED CAPTAIN PRICE (₹ ${smallName.toUpperCase()}) *` : `BASE PRICE (₹ ${smallName.toUpperCase()}) *`}
                            </Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editPlayerBasePrice}
                                onChangeText={setEditPlayerBasePrice}
                                keyboardType="numeric"
                                placeholder="e.g. 20"
                                placeholderTextColor="#94a3b8"
                            />

                            <Text style={styles.fieldLabel}>AGE</Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editPlayerAge}
                                onChangeText={setEditPlayerAge}
                                keyboardType="numeric"
                                placeholder="e.g. 24"
                                placeholderTextColor="#94a3b8"
                            />

                            <Text style={styles.fieldLabel}>CITY / TOWN</Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editPlayerCity}
                                onChangeText={setEditPlayerCity}
                                placeholder="e.g. Mumbai / Ahmedabad"
                                placeholderTextColor="#94a3b8"
                            />

                            <Text style={styles.fieldLabel}>CRICHEROES PROFILE URL</Text>
                            <TextInput
                                style={styles.modalInput}
                                value={editPlayerCricHeroes}
                                onChangeText={setEditPlayerCricHeroes}
                                placeholder="https://cricheroes.in/player/..."
                                placeholderTextColor="#94a3b8"
                                autoCapitalize="none"
                            />

                            <Text style={styles.fieldLabel}>CAREER STATS</Text>
                            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.statMiniLabel}>MATCHES</Text>
                                    <TextInput
                                        style={[styles.modalInput, { textAlign: 'center' }]}
                                        value={editPlayerMatches}
                                        onChangeText={setEditPlayerMatches}
                                        keyboardType="numeric"
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.statMiniLabel}>RUNS</Text>
                                    <TextInput
                                        style={[styles.modalInput, { textAlign: 'center' }]}
                                        value={editPlayerRuns}
                                        onChangeText={setEditPlayerRuns}
                                        keyboardType="numeric"
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.statMiniLabel}>WICKETS</Text>
                                    <TextInput
                                        style={[styles.modalInput, { textAlign: 'center' }]}
                                        value={editPlayerWickets}
                                        onChangeText={setEditPlayerWickets}
                                        keyboardType="numeric"
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.statMiniLabel}>ECONOMY</Text>
                                    <TextInput
                                        style={[styles.modalInput, { textAlign: 'center' }]}
                                        value={editPlayerEconomy}
                                        onChangeText={setEditPlayerEconomy}
                                        placeholder="0.001"
                                        placeholderTextColor="#94a3b8"
                                    />
                                </View>
                            </View>

                            <TouchableOpacity
                                style={[styles.modalSaveBtn, savingPlayer && { opacity: 0.7 }]}
                                onPress={handleSaveEditPlayer}
                                disabled={savingPlayer}
                            >
                                {savingPlayer ? (
                                    <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                    <>
                                        <Save size={16} color="#ffffff" />
                                        <Text style={styles.modalSaveBtnText}>Save Player Changes</Text>
                                    </>
                                )}
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.modalCancelBtn}
                                onPress={() => setEditPlayerModalVisible(false)}
                                disabled={savingPlayer}
                            >
                                <Text style={styles.modalCancelBtnText}>Cancel</Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Tournament Selector Dropdown Modal */}
            <Modal
                visible={tourneyDropdownVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setTourneyDropdownVisible(false)}
            >
                <TouchableOpacity
                    style={styles.dropdownModalOverlay}
                    activeOpacity={1}
                    onPress={() => setTourneyDropdownVisible(false)}
                >
                    <View style={styles.dropdownModalCard}>
                        <View style={styles.dropdownModalHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Trophy size={16} color="#2563eb" />
                                <Text style={styles.dropdownModalTitle}>Select Tournament</Text>
                            </View>
                            <TouchableOpacity onPress={() => setTourneyDropdownVisible(false)} style={styles.modalCloseBtn}>
                                <X size={18} color="#64748b" />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                            {tournaments.map(t => {
                                const isSelected = selectedTournament?._id === t._id;
                                return (
                                    <TouchableOpacity
                                        key={t._id}
                                        style={[styles.dropdownOptionRow, isSelected && styles.dropdownOptionRowActive]}
                                        onPress={() => {
                                            setSelectedTournament(t);
                                            setTourneyDropdownVisible(false);
                                        }}
                                    >
                                        <View style={{ flex: 1, paddingRight: 8 }}>
                                            <Text style={[styles.dropdownOptionName, isSelected && styles.dropdownOptionNameActive]}>
                                                {t.name}
                                            </Text>
                                            <Text style={styles.dropdownOptionMeta}>
                                                {t.status === 'completed' ? '🏆 Completed' : (t.status === 'live' || t.status === 'active') ? '● Live' : '○ Upcoming'} • Squad: {t.squadSizeLimit || 25} • {t.budgetScale === 'K_TO_L' ? 'K → L Scale' : 'L → Cr Scale'}
                                            </Text>
                                        </View>
                                        {isSelected && (
                                            <View style={styles.dropdownCheckBadge}>
                                                <Check size={14} color="#ffffff" />
                                            </View>
                                        )}
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* Profile Management Modal */}
            <Modal
                visible={profileModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setProfileModalVisible(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                    style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.65)', justifyContent: 'flex-end' }}
                >
                    <View style={{ backgroundColor: '#ffffff', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%', paddingBottom: 24 }}>
                        {/* Modal Header */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#eff6ff', justifyContent: 'center', alignItems: 'center' }}>
                                    <User size={20} color="#2563eb" />
                                </View>
                                <View>
                                    <Text style={{ fontSize: 16, fontWeight: '900', color: '#0f172a' }}>Organizer Profile</Text>
                                    <Text style={{ fontSize: 11, color: '#64748b', fontWeight: '600' }}>@{user?.username || 'admin'}</Text>
                                </View>
                            </View>
                            <TouchableOpacity
                                onPress={() => setProfileModalVisible(false)}
                                style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center' }}
                            >
                                <X size={18} color="#64748b" />
                            </TouchableOpacity>
                        </View>

                        {/* Sub Tab Switcher */}
                        <View style={{ flexDirection: 'row', padding: 16, gap: 8, backgroundColor: '#f8fafc' }}>
                            <TouchableOpacity
                                onPress={() => setProfileActiveTab('info')}
                                style={{ flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center', backgroundColor: profileActiveTab === 'info' ? '#2563eb' : '#ffffff', borderWidth: 1, borderColor: profileActiveTab === 'info' ? '#2563eb' : '#e2e8f0' }}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '800', color: profileActiveTab === 'info' ? '#ffffff' : '#64748b' }}>Account Details</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setProfileActiveTab('password')}
                                style={{ flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center', backgroundColor: profileActiveTab === 'password' ? '#2563eb' : '#ffffff', borderWidth: 1, borderColor: profileActiveTab === 'password' ? '#2563eb' : '#e2e8f0' }}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '800', color: profileActiveTab === 'password' ? '#ffffff' : '#64748b' }}>Change Password</Text>
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={{ paddingHorizontal: 20, paddingTop: 16 }} showsVerticalScrollIndicator={false}>
                            {profileActiveTab === 'info' ? (
                                <View style={{ gap: 14 }}>
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 6, textTransform: 'uppercase' }}>Full Name</Text>
                                        <TextInput
                                            value={profileName}
                                            onChangeText={setProfileName}
                                            placeholder="Your Full Name"
                                            placeholderTextColor="#94a3b8"
                                            style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: '#0f172a' }}
                                        />
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 6, textTransform: 'uppercase' }}>Organization / Club Name</Text>
                                        <TextInput
                                            value={profileOrg}
                                            onChangeText={setProfileOrg}
                                            placeholder="e.g. Dabgar Cricket Club"
                                            placeholderTextColor="#94a3b8"
                                            style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: '#0f172a' }}
                                        />
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 6, textTransform: 'uppercase' }}>Mobile / WhatsApp Number</Text>
                                        <TextInput
                                            value={profilePhone}
                                            onChangeText={setProfilePhone}
                                            placeholder="e.g. +91 9876543210"
                                            placeholderTextColor="#94a3b8"
                                            keyboardType="phone-pad"
                                            style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: '#0f172a' }}
                                        />
                                    </View>

                                    <TouchableOpacity
                                        onPress={handleSaveProfile}
                                        disabled={isSavingProfile}
                                        style={{ backgroundColor: '#2563eb', paddingVertical: 13, borderRadius: 14, alignItems: 'center', marginTop: 12, flexDirection: 'row', justifyContent: 'center', gap: 8 }}
                                    >
                                        <Save size={16} color="#ffffff" />
                                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#ffffff' }}>
                                            {isSavingProfile ? 'Saving...' : 'Save Profile Changes'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <View style={{ gap: 14 }}>
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 6, textTransform: 'uppercase' }}>Current Password</Text>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14 }}>
                                            <TextInput
                                                value={profileCurrentPassword}
                                                onChangeText={setProfileCurrentPassword}
                                                secureTextEntry={!profileShowPass}
                                                placeholder="Enter current password"
                                                placeholderTextColor="#94a3b8"
                                                style={{ flex: 1, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: '#0f172a' }}
                                            />
                                            <TouchableOpacity onPress={() => setProfileShowPass(!profileShowPass)}>
                                                {profileShowPass ? <EyeOff size={16} color="#64748b" /> : <Eye size={16} color="#64748b" />}
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 6, textTransform: 'uppercase' }}>New Password</Text>
                                        <TextInput
                                            value={profileNewPassword}
                                            onChangeText={setProfileNewPassword}
                                            secureTextEntry={!profileShowPass}
                                            placeholder="Min. 4 characters"
                                            placeholderTextColor="#94a3b8"
                                            style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: '#0f172a' }}
                                        />
                                    </View>
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 6, textTransform: 'uppercase' }}>Confirm New Password</Text>
                                        <TextInput
                                            value={profileConfirmPassword}
                                            onChangeText={setProfileConfirmPassword}
                                            secureTextEntry={!profileShowPass}
                                            placeholder="Confirm new password"
                                            placeholderTextColor="#94a3b8"
                                            style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: '#0f172a' }}
                                        />
                                    </View>

                                    <TouchableOpacity
                                        onPress={handleUpdatePassword}
                                        disabled={isUpdatingPassword}
                                        style={{ backgroundColor: '#4f46e5', paddingVertical: 13, borderRadius: 14, alignItems: 'center', marginTop: 12, flexDirection: 'row', justifyContent: 'center', gap: 8 }}
                                    >
                                        <Lock size={16} color="#ffffff" />
                                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#ffffff' }}>
                                            {isUpdatingPassword ? 'Updating...' : 'Update Password'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                            <View style={{ height: 40 }} />
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
            {/* Bottom Navigation Bar */}
            <View style={{
                flexDirection: 'row',
                backgroundColor: colors.tabBarBg,
                borderTopWidth: 1,
                borderTopColor: colors.border,
                paddingHorizontal: 6,
                paddingTop: 6,
                paddingBottom: Platform.OS === 'ios' ? 12 : 8,
                gap: 2,
            }}>
                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'tournaments' ? colors.tabActiveBg : 'transparent',
                    }}
                    onPress={() => setActiveTab('tournaments')}
                >
                    <Trophy size={16} color={activeTab === 'tournaments' ? '#2563eb' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'tournaments' ? '#2563eb' : colors.textMuted }} numberOfLines={1}>
                        Hub
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'teams' ? colors.tabActiveBg : 'transparent',
                    }}
                    onPress={() => setActiveTab('teams')}
                >
                    <Shield size={16} color={activeTab === 'teams' ? '#2563eb' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'teams' ? '#2563eb' : colors.textMuted }} numberOfLines={1}>
                        Teams
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'players' ? colors.tabActiveBg : 'transparent',
                    }}
                    onPress={() => setActiveTab('players')}
                >
                    <Users size={16} color={activeTab === 'players' ? '#2563eb' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'players' ? '#2563eb' : colors.textMuted }} numberOfLines={1}>
                        Players
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'transfers' ? (isDark ? '#1e1b4b' : '#eef2ff') : 'transparent',
                    }}
                    onPress={() => setActiveTab('transfers')}
                >
                    <ArrowLeftRight size={16} color={activeTab === 'transfers' ? '#4f46e5' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'transfers' ? '#4f46e5' : colors.textMuted }} numberOfLines={1}>
                        Trades
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'slots' ? (isDark ? '#2e1065' : '#f3e8ff') : 'transparent',
                    }}
                    onPress={() => setActiveTab('slots')}
                >
                    <Layers size={16} color={activeTab === 'slots' ? '#7c3aed' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'slots' ? '#7c3aed' : colors.textMuted }} numberOfLines={1}>
                        Slots
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'credentials' ? (isDark ? '#451a03' : '#fef3c7') : 'transparent',
                    }}
                    onPress={() => setActiveTab('credentials')}
                >
                    <KeyRound size={16} color={activeTab === 'credentials' ? '#d97706' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'credentials' ? '#d97706' : colors.textMuted }} numberOfLines={1}>
                        Logins
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'analytics' ? (isDark ? '#083344' : '#ecfeff') : 'transparent',
                    }}
                    onPress={() => setActiveTab('analytics')}
                >
                    <TrendingUp size={16} color={activeTab === 'analytics' ? '#0891b2' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'analytics' ? '#0891b2' : colors.textMuted }} numberOfLines={1}>
                        Stats
                    </Text>
                </TouchableOpacity>
            </View>
            <SpectatorAnalyticsModal
                visible={Boolean(analyticsTournament)}
                tournamentId={analyticsTournament?._id || ''}
                tournamentName={analyticsTournament?.name}
                onClose={() => setAnalyticsTournament(null)}
            />
        </SafeAreaView>
    );
};

const rawStyles: any = {
    container: {
        flex: 1,
        backgroundColor: '#f8fafc',
    },
    safeTop: {
        paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        backgroundColor: '#ffffff',
    },
    brandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    brandBadge: {
        width: 34,
        height: 34,
        borderRadius: 10,
        backgroundColor: '#2563eb',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0f172a',
    },
    headerSub: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
    },
    logoutBtn: {
        padding: 8,
        borderRadius: 8,
        backgroundColor: '#f1f5f9',
    },
    selectorStrip: {
        backgroundColor: '#ffffff',
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    selectorLabel: {
        fontSize: 9,
        fontWeight: '900',
        color: '#94a3b8',
        letterSpacing: 0.8,
        marginBottom: 6,
    },
    dropdownTrigger: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    dropdownLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1,
    },
    dropdownBadge: {
        width: 34,
        height: 34,
        borderRadius: 8,
        backgroundColor: '#eff6ff',
        alignItems: 'center',
        justifyContent: 'center',
    },
    dropdownTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: '#0f172a',
    },
    dropdownSub: {
        fontSize: 11,
        color: '#64748b',
        marginTop: 2,
    },
    dropdownRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#ffffff',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    dropdownSwitchText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#2563eb',
    },
    tabBarRow: {
        flexDirection: 'row',
        width: '100%',
        backgroundColor: '#ffffff',
    },
    dropdownModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    dropdownModalCard: {
        backgroundColor: '#ffffff',
        borderRadius: 16,
        width: '100%',
        maxHeight: '80%',
        padding: 16,
        shadowColor: '#000',
        shadowOpacity: 0.15,
        shadowRadius: 10,
        elevation: 8,
    },
    dropdownModalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        marginBottom: 8,
    },
    dropdownModalTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: '#0f172a',
    },
    dropdownOptionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 12,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#f1f5f9',
        marginBottom: 8,
        backgroundColor: '#ffffff',
    },
    dropdownOptionRowActive: {
        borderColor: '#2563eb',
        backgroundColor: '#eff6ff',
    },
    dropdownOptionName: {
        fontSize: 14,
        fontWeight: '700',
        color: '#0f172a',
    },
    dropdownOptionNameActive: {
        color: '#2563eb',
        fontWeight: '800',
    },
    dropdownOptionMeta: {
        fontSize: 11,
        color: '#64748b',
        marginTop: 3,
    },
    dropdownCheckBadge: {
        marginLeft: 8,
    },
    selectorScroll: {
        gap: 6,
    },
    pill: {
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
    },
    pillActive: {
        backgroundColor: '#eff6ff',
        borderColor: '#2563eb',
    },
    pillText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#475569',
    },
    pillTextActive: {
        color: '#2563eb',
        fontWeight: '800',
    },
    tabBarContainer: {
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
    },
    tabScroll: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        minWidth: '100%',
        flexGrow: 1,
        paddingHorizontal: 4,
    },
    tabItem: {
        flex: 1,
        minWidth: 54,
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 8,
        paddingHorizontal: 4,
        gap: 3,
        borderBottomWidth: 2,
        borderBottomColor: 'transparent',
    },
    tabItemActive: {
        borderBottomColor: '#2563eb',
    },
    tabItemActiveIndigo: {
        borderBottomColor: '#4f46e5',
    },
    tabItemActivePurple: {
        borderBottomColor: '#7c3aed',
    },
    tabItemActiveAmber: {
        borderBottomColor: '#d97706',
    },
    tabText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#64748b',
        textAlign: 'center',
    },
    tabTextActive: {
        color: '#2563eb',
        fontWeight: '900',
    },
    content: {
        padding: 16,
        paddingBottom: 280,
    },
    kpiGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 14,
    },
    kpiCard: {
        flex: 1,
        minWidth: '46%',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        padding: 12,
    },
    kpiHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4,
    },
    kpiLabel: {
        fontSize: 9,
        fontWeight: '900',
        color: '#94a3b8',
        letterSpacing: 0.5,
    },
    kpiValue: {
        fontSize: 20,
        fontWeight: '900',
        color: '#0f172a',
    },
    kpiSub: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '500',
        marginTop: 1,
    },
    filterChipRow: {
        flexDirection: 'row',
        gap: 6,
        marginBottom: 14,
    },
    filterChip: {
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    filterChipActive: {
        backgroundColor: '#eff6ff',
        borderColor: '#2563eb',
    },
    filterChipActivePurple: {
        backgroundColor: '#f5f3ff',
        borderColor: '#7c3aed',
    },
    filterChipText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#475569',
    },
    filterChipTextActive: {
        color: '#2563eb',
        fontWeight: '900',
    },
    filterChipScroll: {
        gap: 6,
        marginBottom: 10,
    },
    statusFilterChip: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    statusFilterChipActive: {
        backgroundColor: '#2563eb',
        borderColor: '#2563eb',
    },
    statusFilterChipText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#64748b',
    },
    statusFilterChipTextActive: {
        color: '#ffffff',
        fontWeight: '900',
    },
    scopeBanner: {
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 12,
    },
    scopeBannerText: {
        fontSize: 11,
        color: '#1e40af',
        fontWeight: '600',
        flex: 1,
    },
    formCard: {
        backgroundColor: '#ffffff',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
        elevation: 1,
    },
    formCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginBottom: 8,
    },
    formTitle: {
        fontSize: 11,
        fontWeight: '900',
        color: '#0f172a',
        letterSpacing: 0.5,
    },
    input: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
        fontSize: 13,
        color: '#0f172a',
        marginBottom: 8,
        fontWeight: '600',
    },
    inputLabel: {
        fontSize: 10,
        fontWeight: '800',
        color: '#64748b',
        letterSpacing: 0.5,
        marginBottom: 4,
        marginTop: 2,
    },
    scaleOptionBtn: {
        flex: 1,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        backgroundColor: '#ffffff',
        alignItems: 'center',
        justifyContent: 'center',
    },
    scaleOptionBtnActive: {
        borderColor: '#2563eb',
        backgroundColor: '#eff6ff',
    },
    scaleOptionText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#64748b',
    },
    scaleOptionTextActive: {
        color: '#2563eb',
    },
    checkboxRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        paddingHorizontal: 4,
    },
    checkboxLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: '#0f172a',
    },
    checkboxSub: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '500',
    },
    deductionBox: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        padding: 10,
        marginBottom: 8,
    },
    calcText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#475569',
        marginTop: 4,
    },
    calcHighlight: {
        fontWeight: '900',
        color: '#2563eb',
    },
    addBtn: {
        backgroundColor: '#2563eb',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        borderRadius: 10,
        gap: 6,
        marginTop: 2,
    },
    addBtnText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '800',
    },
    listTitle: {
        fontSize: 14,
        fontWeight: '900',
        color: '#0f172a',
        marginBottom: 4,
    },
    listHint: {
        fontSize: 11,
        color: '#64748b',
        marginBottom: 12,
    },
    tourneyCard: {
        backgroundColor: '#ffffff',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 3,
        elevation: 1,
    },
    tourneyCardSelected: {
        borderColor: '#2563eb',
        backgroundColor: '#fafcff',
    },
    tourneyCardTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 10,
    },
    tourneyName: {
        fontSize: 15,
        fontWeight: '900',
        color: '#0f172a',
    },
    tourneyMeta: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '500',
        marginTop: 2,
    },
    statusBadge: {
        backgroundColor: '#f1f5f9',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    statusLive: {
        backgroundColor: '#fef2f2',
    },
    statusText: {
        fontSize: 9,
        fontWeight: '900',
        color: '#64748b',
    },
    statusTextLive: {
        color: '#dc2626',
    },
    statusCompleted: {
        backgroundColor: '#fef3c7',
        borderWidth: 1,
        borderColor: '#fde68a',
    },
    statusTextCompleted: {
        color: '#b45309',
        fontWeight: '900',
    },
    deleteTourneyBtn: {
        padding: 5,
        borderRadius: 6,
        backgroundColor: '#fee2e2',
    },
    actionChipRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
    actionChipPrimary: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#2563eb',
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderRadius: 8,
        gap: 4,
    },
    actionChipPrimaryText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#ffffff',
    },
    actionChipPurple: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f5f3ff',
        borderWidth: 1,
        borderColor: '#ddd6fe',
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderRadius: 8,
        gap: 4,
    },
    actionChipPurpleText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#7c3aed',
    },
    actionChipAmber: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#fffbeb',
        borderWidth: 1,
        borderColor: '#fde68a',
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderRadius: 8,
        gap: 4,
    },
    actionChipAmberText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#b45309',
    },
    actionChip: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: 8,
        gap: 4,
    },
    actionChipText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#334155',
    },
    card: {
        backgroundColor: '#ffffff',
        borderRadius: 14,
        padding: 14,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 10,
    },
    captainCard: {
        backgroundColor: '#fffbeb',
        borderColor: '#fde68a',
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 8,
    },
    cardTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: '#0f172a',
    },
    cardSub: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '500',
        marginTop: 2,
    },
    codeBadge: {
        backgroundColor: '#eff6ff',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
        alignSelf: 'flex-start',
        marginTop: 4,
    },
    codeBadgeText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#1d4ed8',
    },
    captainBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#fef3c7',
        borderWidth: 1,
        borderColor: '#fde68a',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        marginBottom: 8,
        gap: 6,
    },
    captainBannerText: {
        fontSize: 11,
        color: '#92400e',
        fontWeight: '600',
        flex: 1,
    },
    statsStrip: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        backgroundColor: '#f8fafc',
        borderRadius: 8,
        padding: 8,
        marginTop: 4,
    },
    statItem: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '600',
    },
    statBold: {
        fontWeight: '800',
        color: '#0f172a',
    },
    teamRosterFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 8,
        paddingTop: 8,
        borderTopWidth: 1,
        borderTopColor: '#f1f5f9',
    },
    squadLimitNote: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '600',
    },
    viewSquadLink: {
        fontSize: 11,
        fontWeight: '800',
        color: '#2563eb',
    },
    deleteIcon: {
        padding: 4,
    },
    pickerRow: {
        flexDirection: 'row',
        gap: 6,
        marginBottom: 8,
    },
    catPick: {
        flex: 1,
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        paddingVertical: 6,
        borderRadius: 8,
        alignItems: 'center',
    },
    catPickActive: {
        backgroundColor: '#eff6ff',
        borderColor: '#2563eb',
    },
    catPickActivePurple: {
        backgroundColor: '#f5f3ff',
        borderColor: '#7c3aed',
    },
    catPickText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#475569',
    },
    catPickTextActive: {
        color: '#2563eb',
        fontWeight: '900',
    },
    publicFormLinkBtn: {
        paddingHorizontal: 8,
        paddingVertical: 4,
        backgroundColor: '#eff6ff',
        borderRadius: 6,
    },
    publicFormLinkText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#2563eb',
    },
    searchBarContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 7,
        gap: 6,
        marginBottom: 8,
    },
    searchInput: {
        flex: 1,
        fontSize: 12,
        color: '#0f172a',
        fontWeight: '600',
        padding: 0,
    },
    captainPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#fef3c7',
        borderWidth: 1,
        borderColor: '#fde68a',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
        gap: 4,
    },
    captainPillText: {
        fontSize: 9,
        fontWeight: '900',
        color: '#b45309',
    },
    logoInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 10,
    },
    logoPreviewBox: {
        width: 48,
        height: 48,
        borderRadius: 12,
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    logoPreviewImg: {
        width: '100%',
        height: '100%',
        resizeMode: 'contain',
    },
    playerAvatarBox: {
        width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    playerAvatarImg: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    uploadBtnSmall: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 8,
        alignSelf: 'flex-start',
    },
    uploadBtnSmallText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#2563eb',
    },
    clearLogoText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#dc2626',
        marginTop: 2,
    },
    teamHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1,
    },
    teamLogoBox: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    teamLogoBoxSmall: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    teamLogoImg: {
        width: '100%',
        height: '100%',
        resizeMode: 'contain',
    },
    teamLogoFallbackText: {
        fontSize: 11,
        fontWeight: '900',
        color: '#2563eb',
    },
    teamLogoFallbackTextSmall: {
        fontSize: 10,
        fontWeight: '900',
        color: '#2563eb',
    },
    unsoldSection: {
        marginTop: 16,
        paddingTop: 16,
        borderTopWidth: 1,
        borderTopColor: '#e2e8f0',
    },
    unsoldHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    unsoldTitle: {
        fontSize: 13,
        fontWeight: '900',
        color: '#0f172a',
    },
    unsoldSub: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '500',
        marginTop: 1,
    },
    reAuctionBadge: {
        backgroundColor: '#fee2e2',
        borderWidth: 1,
        borderColor: '#fca5a5',
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 6,
    },
    reAuctionBadgeText: {
        fontSize: 9,
        fontWeight: '900',
        color: '#b91c1c',
    },
    reAuctionActionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#2563eb',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
    },
    reAuctionActionBtnText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#ffffff',
    },
    unsoldPlayerCard: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#fee2e2',
        borderRadius: 12,
        padding: 10,
        marginBottom: 6,
    },
    unsoldPlayerName: {
        fontSize: 12,
        fontWeight: '800',
        color: '#0f172a',
    },
    unsoldPlayerMeta: {
        fontSize: 10,
        color: '#64748b',
        marginTop: 2,
    },
    unsoldTag: {
        backgroundColor: '#fee2e2',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
    },
    unsoldTagText: {
        fontSize: 9,
        fontWeight: '900',
        color: '#b91c1c',
    },
    emptySlotBox: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: '#cbd5e1',
        borderRadius: 12,
        padding: 16,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    emptySlotText: {
        fontSize: 11,
        color: '#94a3b8',
        fontWeight: '600',
        textAlign: 'center',
    },
    slotCard: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        padding: 12,
        marginBottom: 8,
    },
    slotCardActive: {
        backgroundColor: '#f5f3ff',
        borderColor: '#7c3aed',
    },
    slotName: {
        fontSize: 13,
        fontWeight: '900',
        color: '#0f172a',
    },
    slotMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
    },
    slotPriceBadge: {
        backgroundColor: '#f5f3ff',
        borderWidth: 1,
        borderColor: '#ddd6fe',
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
    },
    slotPriceText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#7c3aed',
    },
    slotSub: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '600',
    },
    reAuctionTag: {
        backgroundColor: '#fef3c7',
        borderWidth: 1,
        borderColor: '#fde68a',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
    },
    reAuctionTagText: {
        fontSize: 8,
        fontWeight: '900',
        color: '#92400e',
    },
    slotTargetPanel: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 16,
        padding: 14,
        marginTop: 12,
    },
    slotTargetHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#f5f3ff',
        borderWidth: 1,
        borderColor: '#ddd6fe',
        borderRadius: 12,
        padding: 12,
    },
    slotTargetLabel: {
        fontSize: 9,
        fontWeight: '900',
        color: '#7c3aed',
        letterSpacing: 0.5,
    },
    slotTargetTitle: {
        fontSize: 14,
        fontWeight: '900',
        color: '#0f172a',
        marginTop: 2,
    },
    slotTargetSub: {
        fontSize: 10,
        color: '#6d28d9',
        marginTop: 2,
        fontWeight: '600',
    },
    slotTargetPriceBox: {
        alignItems: 'flex-end',
    },
    slotTargetPriceVal: {
        fontSize: 18,
        fontWeight: '900',
        color: '#6d28d9',
    },
    slotTargetPriceUnit: {
        fontSize: 10,
        fontWeight: '800',
        color: '#7c3aed',
    },
    assignedPlayerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        padding: 10,
        marginTop: 6,
    },
    assignedPlayerName: {
        fontSize: 12,
        fontWeight: '800',
        color: '#0f172a',
    },
    assignedPlayerMeta: {
        fontSize: 10,
        color: '#64748b',
        marginTop: 1,
    },
    removeSlotBtn: {
        paddingHorizontal: 8,
        paddingVertical: 4,
        backgroundColor: '#fee2e2',
        borderRadius: 6,
    },
    removeSlotBtnText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#dc2626',
    },
    alreadyShiftedBadge: {
        backgroundColor: '#f5f3ff',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 6,
    },
    alreadyShiftedText: {
        fontSize: 9,
        fontWeight: '800',
        color: '#7c3aed',
    },
    unassignedPlayerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        padding: 10,
        marginTop: 6,
    },
    shiftBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#7c3aed',
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: 8,
    },
    shiftBtnText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#ffffff',
    },
    shareLinksCard: {
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 16,
        padding: 14,
        marginBottom: 14,
    },
    linkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        gap: 8,
    },
    linkTitle: {
        fontSize: 11,
        fontWeight: '800',
        color: '#0f172a',
    },
    linkSub: {
        fontSize: 10,
        color: '#64748b',
        marginTop: 2,
    },
    copyBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
    },
    copyBtnText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#2563eb',
    },
    credDetailsBox: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 8,
        padding: 8,
        marginTop: 6,
    },
    credText: {
        fontSize: 11,
        color: '#475569',
    },
    squadPlayerCard: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        padding: 10,
        marginBottom: 6,
    },
    soldPriceBadge: {
        backgroundColor: '#dcfce7',
        borderWidth: 1,
        borderColor: '#bbf7d0',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    soldPriceText: {
        fontSize: 11,
        fontWeight: '900',
        color: '#15803d',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        justifyContent: 'flex-end',
    },
    modalContainer: {
        backgroundColor: '#ffffff',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        maxHeight: '92%',
        paddingBottom: Platform.OS === 'ios' ? 30 : 20,
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0f172a',
    },
    modalSub: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
        marginTop: 2,
    },
    modalCloseBtn: {
        padding: 6,
        borderRadius: 8,
        backgroundColor: '#f8fafc',
    },
    modalBody: {
        paddingHorizontal: 20,
        paddingTop: 16,
    },
    fieldLabel: {
        fontSize: 10,
        fontWeight: '900',
        color: '#64748b',
        letterSpacing: 0.8,
        marginBottom: 6,
        marginTop: 8,
    },
    statMiniLabel: {
        fontSize: 9,
        fontWeight: '800',
        color: '#94a3b8',
        textAlign: 'center',
        marginBottom: 4,
    },
    modalInput: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
        fontSize: 13,
        fontWeight: '700',
        color: '#0f172a',
        marginBottom: 4,
    },
    modalSaveBtn: {
        backgroundColor: '#2563eb',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 13,
        borderRadius: 12,
        marginTop: 14,
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
        elevation: 2,
    },
    modalSaveBtnText: {
        color: '#ffffff',
        fontSize: 13,
        fontWeight: '900',
    },
    modalCancelBtn: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        borderRadius: 12,
        marginTop: 6,
        marginBottom: 10,
    },
    modalCancelBtnText: {
        color: '#64748b',
        fontSize: 12,
        fontWeight: '700',
    },
    editTourneyIconBox: {
        width: 34,
        height: 34,
        borderRadius: 10,
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#dbeafe',
        alignItems: 'center',
        justifyContent: 'center',
    },
    fieldHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    fixedAdminBadge: {
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#dbeafe',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 5,
    },
    fixedAdminText: {
        fontSize: 9,
        fontWeight: '800',
        color: '#2563eb',
    },
    fieldHelperNote: {
        fontSize: 10,
        color: '#94a3b8',
        fontWeight: '500',
        marginBottom: 4,
    },
    scaleTagBadge: {
        backgroundColor: '#faf5ff',
        borderWidth: 1,
        borderColor: '#e9d5ff',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 5,
    },
    scaleTagText: {
        fontSize: 9,
        fontWeight: '800',
        color: '#7e22ce',
    },
    richCardRow: {
        flexDirection: 'row',
        gap: 8,
    },
    richSelectCard: {
        flex: 1,
        padding: 10,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: '#e2e8f0',
        backgroundColor: '#f8fafc',
    },
    richSelectCardPurple: {
        backgroundColor: '#faf5ff',
        borderColor: '#a855f7',
    },
    richSelectCardBlue: {
        backgroundColor: '#eff6ff',
        borderColor: '#3b82f6',
    },
    richCardTop: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    richCardTitle: {
        fontSize: 11,
        fontWeight: '900',
        color: '#0f172a',
        flex: 1,
    },
    unitPill: {
        paddingHorizontal: 5,
        paddingVertical: 2,
        borderRadius: 5,
    },
    unitPillText: {
        fontSize: 9,
        fontWeight: '900',
    },
    richCardDesc: {
        fontSize: 9.5,
        color: '#64748b',
        lineHeight: 13,
    },
    slabsBox: {
        marginTop: 14,
        padding: 12,
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 14,
    },
    slabsHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    slabsTitle: {
        fontSize: 10,
        fontWeight: '900',
        color: '#0f172a',
        letterSpacing: 0.5,
    },
    dynamicRulesBadge: {
        backgroundColor: '#dbeafe',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 5,
    },
    dynamicRulesText: {
        fontSize: 9,
        fontWeight: '800',
        color: '#1d4ed8',
    },
    slabsSub: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '500',
        marginBottom: 10,
    },
    slabActionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 6,
    },
    slabActionText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#475569',
    },
    slabCardFull: {
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 10,
        padding: 8,
        gap: 6,
    },
    slabCardHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    slabIndexBadge: {
        backgroundColor: '#eff6ff',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    slabIndexText: {
        fontSize: 9.5,
        fontWeight: '900',
        color: '#1d4ed8',
    },
    slabSectionRow: {
        gap: 3,
    },
    slabFieldLabel: {
        fontSize: 8.5,
        fontWeight: '900',
        color: '#64748b',
        letterSpacing: 0.5,
    },
    slabInputsGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    slabInputPrefix: {
        fontSize: 10,
        fontWeight: '700',
        color: '#64748b',
    },
    slabSmallInput: {
        width: 52,
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 6,
        paddingHorizontal: 5,
        paddingVertical: 3,
        fontSize: 11,
        fontWeight: '900',
        color: '#0f172a',
    },
    slabUnitPillsRow: {
        flexDirection: 'row',
        backgroundColor: '#f1f5f9',
        borderRadius: 6,
        padding: 2,
        gap: 2,
    },
    slabUnitPill: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    slabUnitPillActive: {
        backgroundColor: '#2563eb',
    },
    slabUnitPillActiveEmerald: {
        backgroundColor: '#059669',
    },
    slabUnitPillText: {
        fontSize: 9.5,
        fontWeight: '800',
        color: '#64748b',
    },
    slabUnitPillTextActive: {
        color: '#ffffff',
    },
    slabUnitPillTextActiveEmerald: {
        color: '#ffffff',
    },
    editModalFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: '#f8fafc',
        borderTopWidth: 1,
        borderTopColor: '#f1f5f9',
    },
    editModalCancelBtn: {
        paddingHorizontal: 14,
        paddingVertical: 9,
    },
    editModalCancelText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#64748b',
    },
    editModalSubmitBtn: {
        backgroundColor: '#2563eb',
        paddingHorizontal: 18,
        paddingVertical: 10,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    editModalSubmitText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '900',
    },
};

export default SuperAdminScreen;
