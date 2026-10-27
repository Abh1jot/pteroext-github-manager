import { definePterodactylExtension } from '@pterodactyl/sdk';
import AdminGithubManagerScreen from './screens/AdminGithubManagerScreen';
import './styles.css';

export default definePterodactylExtension({
    setup({ screens }: any = {}) {
        if (screens && typeof screens.register === 'function') {
            screens.register('admin-github-manager', () => Promise.resolve({ default: AdminGithubManagerScreen }));
        }
    },
});
