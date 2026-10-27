import { definePterodactylExtension } from '@pterodactyl/sdk';
import './styles.css';

export default definePterodactylExtension({
    setup({ screens }: any = {}) {
        if (screens && typeof screens.register === 'function') {
            screens.register('admin-github-manager', () => import('./screens/AdminGithubManagerScreen'));
        }
    },
});
