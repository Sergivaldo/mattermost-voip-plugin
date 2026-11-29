module.exports = {
  presets: [
    ['@babel/preset-env', {targets: {browsers: 'defaults'}}],
    ['@babel/preset-react', {runtime: 'classic'}],
    '@babel/preset-typescript'
  ]
};
