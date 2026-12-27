PLUGIN_ID := junior.sergivaldo.mattermost-voice-messages
PLUGIN_VERSION := 0.3.34

ifeq ($(shell uname -s),Darwin)
TAR_COMMAND = cd dist && COPYFILE_DISABLE=1 tar --disable-copyfile --exclude=$(PLUGIN_ID)/webapp/main.js -czf $(PLUGIN_ID)-$(PLUGIN_VERSION).tar.gz $(PLUGIN_ID)
else
TAR_COMMAND = tar --exclude=$(PLUGIN_ID)/webapp/main.js -czf dist/$(PLUGIN_ID)-$(PLUGIN_VERSION).tar.gz -C dist $(PLUGIN_ID)
endif

.PHONY: build build-webapp build-server package clean
build: build-webapp build-server package

build-webapp:
	cd webapp && npm install && npm run build

build-server:
	mkdir -p server/dist
	cd server && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o dist/plugin-linux-amd64 .

package:
	mkdir -p dist/$(PLUGIN_ID)/webapp/dist dist/$(PLUGIN_ID)/server/dist
	cp plugin.json dist/$(PLUGIN_ID)/plugin.json
	cp webapp/dist/main.js dist/$(PLUGIN_ID)/webapp/dist/main.js
	cp server/dist/plugin-linux-amd64 dist/$(PLUGIN_ID)/server/dist/plugin-linux-amd64
	$(TAR_COMMAND)

clean:
	rm -rf dist webapp/dist server/dist
