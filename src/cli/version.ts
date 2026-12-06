import packageJson from '../../package.json' with { type: 'json' };

/** The version of the package, bundled at build time. */
export const version: string = packageJson.version;
