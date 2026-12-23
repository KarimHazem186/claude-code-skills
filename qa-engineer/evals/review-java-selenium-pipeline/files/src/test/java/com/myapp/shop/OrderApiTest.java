package com.myapp.shop;

import static io.restassured.RestAssured.given;

import io.restassured.RestAssured;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class OrderApiTest {

    static String token;

    @BeforeAll
    static void setUp() {
        RestAssured.baseURI = "https://api.shop.example.com";
        token = given()
                .contentType("application/json")
                .body("{\"email\":\"qa@example.com\",\"password\":\"Qa12345!\"}")
                .post("/auth/login")
                .then().extract().path("token");
    }

    @Test
    void createOrder() {
        given()
                .log().all()
                .header("Authorization", "Bearer " + token)
                .contentType("application/json")
                .body("{\"productId\":1,\"quantity\":2}")
                .when().post("/orders")
                .then().statusCode(201);
    }

    @Test
    void getOrder() {
        given()
                .header("Authorization", "Bearer " + token)
                .when().get("/orders/1001")
                .then().statusCode(200);
    }
}
