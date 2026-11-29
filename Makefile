PLUGIN_ID := com.example.mattermost-voice-messages
PLUGIN_VERSION := 0.1.0

.PHONY: build build-webapp build-server package clean
build: build-webapp build-server package

build-webapp:
	cd webapp && npm install && npm run build

build-server:
	mkdir -p server/dist
	cd server && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o dist/plugin-linux-amd64 .

package:
	mkdir -p dist/$(PLUGIN_ID)/webapp dist/$(PLUGIN_ID)/server/dist
	cp plugin.json dist/$(PLUGIN_ID)/plugin.json
	cp webapp/dist/main.js dist/$(PLUGIN_ID)/webapp/main.js
	cp server/dist/plugin-linux-amd64 dist/$(PLUGIN_ID)/server/dist/plugin-linux-amd64
	tar -czf dist/$(PLUGIN_ID)-$(PLUGIN_VERSION).tar.gz -C dist $(PLUGIN_ID)

clean:
	rm -rf dist webapp/dist server/dist
