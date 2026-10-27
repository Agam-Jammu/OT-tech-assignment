import stylistic from '@stylistic/eslint-plugin';

export default [
    {
        files: ['src/**/*.js'],
        plugins: { '@stylistic': stylistic },
        rules: {
            '@stylistic/max-len': ['error', { code: 100, tabWidth: 4 }],
        },
    },
];
