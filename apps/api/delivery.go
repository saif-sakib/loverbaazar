package main

import (
	_ "embed"
	"encoding/json"
)

//go:embed delivery-districts.json
var deliveryDistrictJSON []byte

type deliveryDistrict struct {
	name, division string
}

var deliveryDistricts = func() map[string]deliveryDistrict {
	var divisions []struct {
		Name      string
		Districts []struct{ Code, Name string }
	}
	if err := json.Unmarshal(deliveryDistrictJSON, &divisions); err != nil {
		panic(err)
	}
	districts := make(map[string]deliveryDistrict)
	for _, division := range divisions {
		for _, district := range division.Districts {
			districts[district.Code] = deliveryDistrict{district.Name, division.Name}
		}
	}
	return districts
}()
