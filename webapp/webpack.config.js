const path = require('path');

module.exports = {
  entry: './src/index.tsx',
  resolve: {extensions: ['.js', '.jsx', '.ts', '.tsx']},
  module: {
    rules: [
      {test: /\.(js|jsx|ts|tsx)$/, exclude: /node_modules/, use: 'babel-loader'},
      {test: /\.css$/, use: ['style-loader', 'css-loader']}
    ]
  },
  externals: {
    react: 'React',
    'react-dom': 'ReactDOM',
    'react-intl': 'ReactIntl',
    redux: 'Redux',
    'react-redux': 'ReactRedux',
    'react-router-dom': 'ReactRouterDom',
    'prop-types': 'PropTypes'
  },
  output: {
    path: path.resolve(__dirname, 'dist'),
    publicPath: '/',
    filename: 'main.js'
  }
};
